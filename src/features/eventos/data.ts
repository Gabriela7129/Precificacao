/**
 * CRUD e hooks da coleção `eventos`.
 */
import { useEffect, useState } from 'react'
import { doc, onSnapshot } from 'firebase/firestore'
import { db } from '../../lib/firebase'
import {
  createDoc,
  deleteDoc,
  updateDoc,
  useCollection,
  type CollectionState,
} from './firestore'
import type { Evento, WithId } from './types'

/** Todos os eventos (listener em tempo real). */
export function useEventos(): CollectionState<Evento> {
  return useCollection<Evento>('eventos')
}

/** Um evento específico (listener em tempo real). */
export function useEvento(id: string | undefined): {
  data: WithId<Evento> | null
  loading: boolean
  error: Error | null
} {
  const [state, setState] = useState<{
    data: WithId<Evento> | null
    loading: boolean
    error: Error | null
  }>({ data: null, loading: Boolean(id), error: null })

  useEffect(() => {
    if (!id) {
      setState({ data: null, loading: false, error: null })
      return
    }
    setState((s) => ({ ...s, loading: true }))
    const unsubscribe = onSnapshot(
      doc(db, 'eventos', id),
      (snap) => {
        setState({
          data: snap.exists() ? { id: snap.id, ...(snap.data() as Evento) } : null,
          loading: false,
          error: null,
        })
      },
      (err) => setState({ data: null, loading: false, error: err }),
    )
    return unsubscribe
  }, [id])

  return state
}

export async function createEvento(data: Evento): Promise<string> {
  return createDoc<Evento>('eventos', data)
}

export async function updateEvento(id: string, data: Partial<Evento>): Promise<void> {
  await updateDoc<Evento>('eventos', id, data)
}

export async function deleteEvento(id: string): Promise<void> {
  await deleteDoc('eventos', id)
}

let seq = 0
/** Id local para linhas novas de useFieldArray (único por sessão). */
export function newLineId(prefix: string): string {
  seq += 1
  return `${prefix}-${Date.now().toString(36)}-${seq}`
}

/**
 * Duplica um evento: mesmos dados, título com sufixo "(cópia)",
 * ids de linhas novos. Retorna o id do novo doc.
 */
export async function duplicateEvento(ev: WithId<Evento>): Promise<string> {
  const copy: Evento = {
    categoria: ev.categoria,
    titulo: `${ev.titulo} (cópia)`,
    dataEvento: ev.dataEvento,
    dataFim: ev.dataFim ?? null,
    local: ev.local ?? null,
    valorEvento: ev.valorEvento ?? null,
    transporte: (ev.transporte ?? []).map((l) => ({ ...l, id: newLineId('tr') })),
    alimentacao: (ev.alimentacao ?? []).map((l) => ({ ...l, id: newLineId('al') })),
    demaisGastos: (ev.demaisGastos ?? []).map((l) => ({ ...l, id: newLineId('dg') })),
    ganhos: (ev.ganhos ?? []).map((l) => ({ ...l, id: newLineId('gn') })),
  }
  return createEvento(copy)
}

/** Ordenação canônica da lista: data de início, mais recente primeiro. */
export function sortEventosByDateDesc<T extends Evento>(list: T[]): T[] {
  return [...list].sort((a, b) => (b.dataEvento || '').localeCompare(a.dataEvento || ''))
}
