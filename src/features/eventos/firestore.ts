/**
 * Serviço Firestore do app Eventos — espaço único compartilhado pela allowlist
 * (sem workspaces). Todas as coleções são raiz: `/{collection}/{docId}`.
 *
 * Padrão de uso:
 *   const { data: eventos, loading } = useCollection<Evento>('eventos')
 *   const id = await createDoc<Evento>('eventos', { ... })
 *   await updateDoc('eventos', id, { titulo: 'X' })
 *   await deleteDoc('eventos', id)
 *
 * Regras:
 * - `createDoc` injeta `createdAt` (serverTimestamp).
 * - `updateDoc` injeta `updatedAt` (serverTimestamp).
 * - `useCollection` mantém listener em tempo real e retorna `WithId<T>[]`.
 */

import { useEffect, useState } from 'react'
import {
  addDoc,
  collection,
  deleteDoc as fsDeleteDoc,
  doc,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  updateDoc as fsUpdateDoc,
  type CollectionReference,
  type DocumentData,
} from 'firebase/firestore'
import { db } from '../../lib/firebase'
import type { WithId } from '../../types'

export const COLLECTIONS = {
  users: 'users',
  eventos: 'eventos',
  categorias: 'categorias',
} as const

export type CollectionName = (typeof COLLECTIONS)[keyof typeof COLLECTIONS]

export function collectionRef(name: CollectionName): CollectionReference<DocumentData> {
  return collection(db, name)
}

/** Cria um doc injetando `createdAt`. Retorna o id gerado. */
export async function createDoc<T extends object>(
  name: CollectionName,
  data: T,
): Promise<string> {
  const ref = await addDoc(collectionRef(name), {
    ...data,
    createdAt: serverTimestamp(),
  })
  return ref.id
}

/** Atualização parcial; injeta `updatedAt`. */
export async function updateDoc<T extends object>(
  name: CollectionName,
  docId: string,
  data: Partial<T>,
): Promise<void> {
  await fsUpdateDoc(doc(db, name, docId), {
    ...data,
    updatedAt: serverTimestamp(),
  })
}

/** Remove o doc definitivamente. */
export async function deleteDoc(name: CollectionName, docId: string): Promise<void> {
  await fsDeleteDoc(doc(db, name, docId))
}

export interface CollectionState<T> {
  data: WithId<T>[]
  loading: boolean
  error: Error | null
}

/**
 * Escuta em tempo real todos os docs de uma coleção (ordenados por createdAt
 * quando disponível). Recargas do listener são silenciosas.
 */
export function useCollection<T>(name: CollectionName): CollectionState<T> {
  const [state, setState] = useState<CollectionState<T>>({
    data: [],
    loading: true,
    error: null,
  })

  useEffect(() => {
    setState((s) => ({ ...s, loading: true }))
    const q = query(collectionRef(name))
    const unsubscribe = onSnapshot(
      q,
      (snap) => {
        const data = snap.docs.map((d) => ({ id: d.id, ...(d.data() as T) }))
        setState({ data, loading: false, error: null })
      },
      (err) => {
        // eslint-disable-next-line no-console
        console.error(`[firestore] listener ${name}:`, err)
        setState({ data: [], loading: false, error: err })
      },
    )
    return unsubscribe
  }, [name])

  return state
}

/** Leitura única de um doc (sem listener). */
export async function getDocOnce<T>(name: CollectionName, docId: string): Promise<WithId<T> | null> {
  const { getDoc } = await import('firebase/firestore')
  const snap = await getDoc(doc(db, name, docId))
  return snap.exists() ? { id: snap.id, ...(snap.data() as T) } : null
}

export { orderBy }
