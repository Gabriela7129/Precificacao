/**
 * Helpers de dados locais do módulo de Insumos.
 *
 * Complementa o contrato de `src/services/firestore.ts` com a operação
 * composta "registrar entrada de estoque" (atualiza insumo + cria
 * supplyEntry em transação). Não edita `src/services/`.
 */

import { collection, doc, runTransaction, serverTimestamp } from 'firebase/firestore'
import { db } from '../../lib/firebase'
import { weightedAverageCost } from '../../lib/calculations'
import { COLLECTIONS } from '../../services/firestore'
import type { Supply, WithId } from '../../types'

export interface SupplyEntryInput {
  quantity: number
  totalValue: number
  /** "yyyy-mm-dd" — data da compra. */
  date: string
  note: string
}

export interface SupplyEntryResult {
  unitCost: number
  newAverageCost: number
  newStock: number
}

/**
 * Registra uma entrada de estoque em transação:
 * - recalcula o custo médio ponderado (fórmula de `src/lib/calculations.ts`)
 * - atualiza `currentStock`, `averageCost` e `totalStockValue` do insumo
 * - cria o documento em `supplyEntries`
 */
export async function registerSupplyEntry(
  workspaceId: string,
  supply: WithId<Supply>,
  input: SupplyEntryInput,
): Promise<SupplyEntryResult> {
  const unitCost = input.totalValue / input.quantity
  const ref = doc(db, COLLECTIONS.supplies, supply.id)
  const entryRef = doc(collection(db, COLLECTIONS.supplyEntries))
  return runTransaction(db, async (transaction) => {
    const current = (await transaction.get(ref)).data()
    if (!current || current.workspaceId !== workspaceId) throw new Error('Insumo indisponível.')

    const newAverageCost = weightedAverageCost(
      current.currentStock,
      current.averageCost,
      input.quantity,
      input.totalValue,
    )
    const newStock = current.currentStock + input.quantity

    transaction.update(ref, {
      currentStock: newStock,
      averageCost: newAverageCost,
      totalStockValue: newStock * newAverageCost,
      updatedAt: serverTimestamp(),
    })
    transaction.set(entryRef, {
      workspaceId,
      supplyId: supply.id,
      quantity: input.quantity,
      totalValue: input.totalValue,
      unitCost,
      date: input.date,
      note: input.note,
      createdAt: serverTimestamp(),
    })

    return { unitCost, newAverageCost, newStock }
  })
}

/** Data local de hoje como "yyyy-mm-dd" (fuso do usuário, não UTC). */
export function todayYmd(): string {
  const now = new Date()
  const month = String(now.getMonth() + 1).padStart(2, '0')
  const day = String(now.getDate()).padStart(2, '0')
  return `${now.getFullYear()}-${month}-${day}`
}
