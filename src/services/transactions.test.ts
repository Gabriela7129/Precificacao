import { beforeEach, expect, it, vi } from 'vitest'
import { registerSupplyEntry } from '../features/insumos/data'
import { reavaliarComponente } from '../features/componentes/data'
import { replaceProductVersion } from './firestore'
import type { Product, SemiFinishedComponent, Supply, WithId } from '../types'

// Banco em memória: repete a operação se outro commit mudar a revisão lida.
const state = vi.hoisted(() => ({ rows: new Map<string, Record<string, unknown>>(), rev: 0, failSet: false }))
vi.mock('../lib/firebase', () => ({ db: {} }))
vi.mock('firebase/firestore', () => {
  let id = 0
  const doc = (path: string, collection?: string, key?: string) =>
    ({ id: key ?? String(++id), path: `${collection ?? path}/${key ?? id}` })
  type Ref = ReturnType<typeof doc>
  type Data = Record<string, unknown>
  function batch() {
    const rows = new Map(state.rows)
    return {
      get: async (ref: Ref) => ({ exists: () => rows.has(ref.path), data: () => rows.get(ref.path) }),
      set: (ref: Ref, data: Data) => {
        if (state.failSet) throw new Error('falha na criação')
        rows.set(ref.path, data)
      },
      update: (ref: Ref, data: Data) => rows.set(ref.path, { ...rows.get(ref.path), ...data }),
      commit: () => { state.rows = rows; state.rev++ },
    }
  }
  return {
    Timestamp: class {},
    doc, collection: (_: unknown, name: string) => name, serverTimestamp: () => 'now',
    runTransaction: async (_: unknown, fn: (tx: ReturnType<typeof batch>) => Promise<unknown>) => {
      for (let i = 0; i < 5; i++) {
        const start = state.rev
        const tx = batch()
        const result = await fn(tx)
        if (start !== state.rev) continue
        tx.commit()
        return result
      }
      throw new Error('conflito persistente')
    },
  }
})

beforeEach(() => {
  state.rows.clear()
  state.failSet = false
})

const next = {
  name: 'Produto', components: [], packaging: [], finalHumanTimeHours: 0,
  finalHumanProfile: 'operational' as const, directCost: 8, profitMargin: 50,
  marketplaceId: null, desiredNetValue: null, salePrice: 12,
}
const product: WithId<Product> = {
  ...next, id: 'p', workspaceId: 'w', version: 3, isArchived: false,
  directCost: 6, salePrice: 9, createdAt: 'start', updatedAt: 'before',
}

it('apenas uma reavaliação de produto cria a próxima versão', async () => {
  state.rows.set('products/p', { ...product })
  const run = () => replaceProductVersion('w', product, next)
  const results = await Promise.allSettled([run(), run()])
  const success = results.filter(r => r.status === 'fulfilled')
  expect(success).toHaveLength(1)
  expect(state.rows.size).toBe(2)
  expect(state.rows.get('products/p')).toMatchObject({ directCost: 6, salePrice: 9, version: 3, isArchived: true })
  expect(state.rows.get(`products/${success[0].value}`)).toEqual({
    ...next, workspaceId: 'w', version: 4, isArchived: false, createdAt: 'now',
  })
})

it.each([{ version: 4 }, { updatedAt: 'after' }, { workspaceId: 'other' }, { isArchived: true }])(
  'recusa produto divergente sem gravar: %o', async delta => {
    const current = { ...product, ...delta }
    state.rows.set('products/p', current)
    await expect(replaceProductVersion('w', product, next)).rejects.toThrow(/Versão/)
    expect([...state.rows.values()]).toEqual([current])
  },
)
const tela = { id: 'a', workspaceId: 'w', currentStock: 1, averageCost: 9 } as WithId<Supply>
const entrada = (totalValue: number) => registerSupplyEntry('w', tela, {
  quantity: 5, totalValue, date: '2026-01-01', note: '',
})

it('soma duas compras ao estoque real e registra cada entrada uma vez', async () => {
  state.rows.set('supplies/a', { workspaceId: 'w', currentStock: 10, averageCost: 2 })
  const results = await Promise.all([entrada(20), entrada(40)])
  expect(results.map(r => r.newStock).sort()).toEqual([15, 20])
  expect(state.rows.get('supplies/a')).toMatchObject({ currentStock: 20, averageCost: 4, totalStockValue: 80 })
  const entries = [...state.rows.values()].filter(row => row.supplyId === 'a')
  expect(entries.map(row => row.unitCost).sort()).toEqual([4, 8])
})

it('não arquiva nem altera o saldo quando a segunda gravação falha', async () => {
  const supply = { workspaceId: 'w', currentStock: 10, averageCost: 2 }
  state.rows.set('products/p', { ...product })
  state.rows.set('supplies/a', supply)
  state.failSet = true
  await expect(replaceProductVersion('w', product, next)).rejects.toThrow('falha na criação')
  await expect(entrada(20)).rejects.toThrow('falha na criação')
  expect([...state.rows.values()]).toEqual([product, supply])
})

it('não lança histórico de insumo removido', async () => {
  await expect(entrada(20)).rejects.toThrow()
  expect(state.rows.size).toBe(0)
})

it('reavalia componente legado uma vez, preservando o custo anterior', async () => {
  const original = { workspaceId: 'w', version: 1, name: 'Caixa', isPackaging: true,
    unitCost: 9, humanTimeHours: 0, humanProfile: 'operational', isArchived: false }
  state.rows.set('semiFinishedComponents/a', original)
  const atual = { ...original, id: 'a' } as WithId<SemiFinishedComponent>
  const run = () => reavaliarComponente('w', atual, [], [], [], null)
  const results = await Promise.allSettled([run(), run()])
  expect(results.filter(r => r.status === 'fulfilled')).toHaveLength(1)
  expect(state.rows.size).toBe(2)
  expect(state.rows.get('semiFinishedComponents/a')).toMatchObject({ ...original, isArchived: true })
  expect([...state.rows.values()].find(v => !v.isArchived)).toMatchObject({ version: 2, isPackaging: true, unitCost: 0 })
})
