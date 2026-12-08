/**
 * Categorias de evento — coleção `categorias` ({ nome }).
 * Seleção no topo do formulário + criação inline.
 */
import { createDoc, useCollection, type CollectionState } from '../firestore'
import { normalizeSearch } from '../../../lib/search'
import type { Categoria } from '../types'

export function useCategorias(): CollectionState<Categoria> {
  return useCollection<Categoria>('categorias')
}

/** Cria categoria nova (ignorando maiúsculas/acentos duplicados). Retorna o nome salvo. */
export async function createCategoria(
  nome: string,
  existentes: Categoria[],
): Promise<string | null> {
  const trimmed = nome.trim()
  if (!trimmed) return null
  const dup = existentes.some((c) => normalizeSearch(c.nome) === normalizeSearch(trimmed))
  if (dup) return trimmed
  await createDoc<Categoria>('categorias', { nome: trimmed })
  return trimmed
}

/** Categorias ordenadas por nome (sem acento/maiúscula). */
export function sortCategorias<T extends Categoria>(cats: T[]): T[] {
  return [...cats].sort((a, b) => normalizeSearch(a.nome).localeCompare(normalizeSearch(b.nome)))
}
