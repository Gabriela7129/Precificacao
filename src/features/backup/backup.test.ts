import { describe, expect, it } from 'vitest'
import { collections, inspect, openBackup, seal, type Snapshot } from './archive'

import { overdue } from './history'
import { collect } from './reader'

const project = 'demo-laeti'
const root = `projects/${project}/databases/(default)/documents`
const workspace = 'th1su6PkVx9Gjwkdocqr'
const password = 'apenas teste local'
const stamp = '2026-01-01T12:00:00.123456Z'
const scope = { workspaceId: { stringValue: workspace } }
function sample(): Snapshot {
  const groups = Object.fromEntries(collections.map(key => [key, [] as Snapshot['groups']['products']])) as Snapshot['groups']
  groups.workspaces = [{ name: `${root}/workspaces/${workspace}`, fields: {} }]
  groups.supplies = [{ name: `${root}/supplies/s`, fields: scope }]
  groups.products = [1, 2].map(version => ({ name: `${root}/products/p${version}`, fields: {
    ...scope, version: { integerValue: String(version) }, isArchived: { booleanValue: version === 1 },
    legacy: { integerValue: '9223372036854775807' }, ref: { referenceValue: `${root}/supplies/s` },
    when: { timestampValue: stamp }, raw: { bytesValue: 'AA==' },
    supplies: { arrayValue: { values: [{ mapValue: { fields: {
      supplyId: { stringValue: 's' }, unitCostSnapshot: { doubleValue: 3.25 },
    } } }] } },
  } }))
  return { version: 1, project, readTime: stamp, groups,
    counts: Object.fromEntries(collections.map(k => [k, groups[k].length])) }
}

describe('Arquivo Laeti', () => {
  it('identifica cada entrada e versão afetada sem modificar a cópia', () => {
    const data = sample()
    for (const product of data.groups.products) Object.assign(product.fields!, {
      name: { stringValue: 'Caderno' }, components: { arrayValue: { values: [
        { mapValue: { fields: { componentId: { stringValue: 'ausente' } } } },
      ] } },
    })
    data.groups.supplyEntries = [{ name: `${root}/supplyEntries/e1`, fields: {
      ...scope, supplyId: { stringValue: 'papel' }, date: { stringValue: '2026-01-03' },
    } }]
    data.counts.supplyEntries = 1
    const original = structuredClone(data)
    const warnings = inspect(data, project)
    expect(warnings).toHaveLength(3)
    expect(warnings.join()).toMatch(/Entrada.*03\/01\/2026.*e1.*Insumo.*papel/)
    expect(warnings.join()).toMatch(/Caderno.*v1.*arquivado.*ausente/)
    expect(warnings.join()).toMatch(/Caderno.*v2.*ativo.*ausente/)
    expect(data).toEqual(original)
  })
  it('não aceita perda de páginas, erro intermediário, leitura em outro instante ou rede interrompida', async () => {
    const source = sample()
    for (const response of [[], [{ error: { code: 403 } }], [{ readTime: '2026-01-01T12:01:00Z' }], null]) {
      let calls = 0
      const request: typeof fetch = async () => {
        if (!calls++) return Response.json([{ found: source.groups.workspaces[0], readTime: stamp }])
        if (!response) throw new TypeError('offline')
        return Response.json(response)
      }
      await expect(collect(project, async () => 'synthetic', request)).rejects.toThrow()
      expect(calls).toBe(2)
    }
  })

  it('rejeita duplicata, workspace diferente, versão desconhecida e projeto diferente', () => {
    const data = sample()
    expect(() => inspect(data, 'demo-outro')).toThrow()
    expect(() => inspect({ ...data, version: 2 } as unknown as Snapshot, project)).toThrow()
    data.groups.products[1].name = data.groups.products[0].name
    expect(() => inspect(data, project)).toThrow()
    const other = sample()
    other.groups.workspaces[0].name = `${root}/workspaces/outro`
    expect(() => inspect(other, project)).toThrow()
  })
  it('lembra pela idade da cópia conferida, não pelo download ou data da conferência', () => {
    const now = Date.parse(stamp) + 7 * 86400000
    const entry = { readTime: stamp, at: now, checked: false }
    expect(overdue([entry], now - 1)).toBe(true)
    entry.checked = true
    expect(overdue([entry], now - 1)).toBe(false)
    expect(overdue([entry], now)).toBe(true)
  })
  it('fixa o instante do servidor, filtra, pagina e aborta se faltar a última coleção', async () => {
    const source = sample()
    const calls: string[] = []
    let fail = false
    const request: typeof fetch = async (url, init) => {
      const body = JSON.parse(String(init?.body))
      if (String(url).endsWith(':batchGet')) {
        expect(body.documents).toEqual([source.groups.workspaces[0].name])
        return Response.json([{ found: source.groups.workspaces[0], readTime: stamp }])
      }
      expect(body.readTime).toBe(stamp)
      const q = body.structuredQuery
      const key: keyof Snapshot['groups'] = q.from[0].collectionId
      calls.push(key)
      if (['eventos', 'categorias'].includes(key)) expect(q.where).toBeUndefined()
      else expect(q.where.fieldFilter).toEqual({ field: { fieldPath: 'workspaceId' }, op: 'EQUAL', value: scope.workspaceId })
      if (fail && key === 'categorias') return new Response(null, { status: 429 })
      const docs = source.groups[key]
      const start = q.startAt ? docs.findIndex(d => d.name === q.startAt.values[0].referenceValue) + 1 : 0
      const page = docs.slice(start, start + q.limit)
      return Response.json(page.length ? page.map(document => ({ document, readTime: stamp })) : [{ readTime: stamp }])
    }
    const read = () => collect(project, async () => 'synthetic', request, 1)
    expect(await read()).toEqual(source)
    expect(calls.filter(k => k === 'products')).toHaveLength(3)
    expect(calls).not.toContain('users')
    fail = true
    await expect(read()).rejects.toThrow(/cota/)
  })
  it('rejeita escopo indevido, tipos e contagem; sinaliza referência órfã sem apagar o histórico', () => {
    const data = sample()
    data.groups.supplies = []
    expect(() => inspect(data, project)).toThrow()
    data.counts.supplies = 0
    expect(inspect(data, project).join()).toContain('Insumo')
    data.groups.products[0].fields!.bad = { integerValue: 3.2 }
    expect(() => inspect(data, project)).toThrow()
    delete data.groups.products[0].fields!.bad
    data.groups.products[0].fields!.workspaceId = { stringValue: 'outro' }
    expect(() => inspect(data, project)).toThrow()
    expect(() => inspect({ ...sample(), groups: { ...sample().groups, users: [] } } as Snapshot, project)).toThrow()
  })
  it('recupera em destino vazio em memória sem normalizar campos, IDs e versões', async () => {
    const source = sample()
    const file = await seal(source, password)
    const copy = await openBackup(file, password, project)
    const isolated = new Map(Object.values(copy.groups).flat().map(d => [d.name, d.fields]))
    expect(isolated.size).toBe(4)
    expect(isolated.get(`${root}/products/p1`)).toEqual(source.groups.products[0].fields)
    expect(copy).toEqual(source)
    expect(inspect(copy, project)).toEqual([])
    expect(await seal(source, password)).not.toEqual(file)
    await expect(openBackup(file, 'outra senha de teste', project)).rejects.toThrow(/Senha/)
    file[file.length - 1] ^= 1
    await expect(openBackup(file, password, project)).rejects.toThrow(/Senha/)
    file[0] ^= 1
    await expect(openBackup(file, password, project)).rejects.toThrow(/incompatível/)
  })
})
