import { FIXED_WORKSPACE_ID } from '../../lib/workspace'
import { BackupError, collections, inspect, rootFor, scoped, timestamp, workspaceName,
  type Document, type Snapshot } from './archive'

const partial = 'Resposta incompleta do Firestore. Nenhum arquivo gerado.'
type Row = { found?: Document; document?: Document; readTime?: string; error?: unknown; skippedResults?: number }

// Só leitura via REST com o ID token do Firebase Auth (sujeito às mesmas Security Rules).
export async function collect(project: string, token: () => Promise<string>, request = fetch, limit = 200): Promise<Snapshot> {
  if (!/^[a-z0-9-]+$/.test(project)) throw new BackupError('Projeto inválido.')
  async function post(method: 'batchGet' | 'runQuery', body: unknown): Promise<Row[]> {
    const response = await request(`https://firestore.googleapis.com/v1/${rootFor(project)}:${method}`, {
      method: 'POST', cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(60000),
      headers: { Authorization: `Bearer ${await token()}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
    if (response.status === 429) throw new BackupError('Limite de leituras ou cota atingida. Tente mais tarde.')
    if ([401, 403].includes(response.status)) throw new BackupError('Acesso negado. Entre novamente e confira suas permissões.')
    if (!response.ok) throw new BackupError('Leitura interrompida. Confira a conexão e recomece.')
    const rows = await response.json()
    if (!Array.isArray(rows) || !rows.length || rows.some(r => !r || r.error || r.skippedResults)) throw new BackupError(partial)
    return rows
  }
  const first = await post('batchGet', { documents: [workspaceName(project)] })
  const { found, readTime } = first[0]
  if (first.length !== 1 || found?.name !== workspaceName(project) || !timestamp(readTime)) throw new BackupError(partial)
  const groups = {} as Snapshot['groups']
  groups.workspaces = [found]
  for (const key of collections) {
    if (key === 'workspaces') continue
    const docs: Document[] = []
    groups[key] = docs
    const seen = new Set<string>()
    const where = scoped.some(k => k === key) ? { fieldFilter: {
      field: { fieldPath: 'workspaceId' }, op: 'EQUAL', value: { stringValue: FIXED_WORKSPACE_ID },
    } } : undefined
    while (true) {
      const last = docs.at(-1)
      const rows = await post('runQuery', { readTime, structuredQuery: {
        from: [{ collectionId: key }], where, limit,
        orderBy: [{ field: { fieldPath: '__name__' }, direction: 'ASCENDING' }],
        startAt: last && { values: [{ referenceValue: last.name }], before: false },
      } })
      if (!rows.some(row => row.readTime === readTime)) throw new BackupError(partial)
      const before = docs.length
      for (const row of rows) {
        if (row.readTime !== undefined && row.readTime !== readTime) throw new BackupError(partial)
        if (!row.document && rows.length === 1 && Object.keys(row).every(k => k === 'readTime' || k === 'done')) break
        const doc = row.document
        if (!doc?.name?.startsWith(`${rootFor(project)}/${key}/`) || seen.has(doc.name)) throw new BackupError(partial)
        seen.add(doc.name)
        docs.push(doc)
      }
      if (docs.length - before < limit) break
      if (docs.length - before > limit) throw new BackupError(partial)
    }
  }
  const counts = Object.fromEntries(collections.map(k => [k, groups[k].length]))
  const snapshot: Snapshot = { version: 1, project, readTime, groups, counts }
  inspect(snapshot, project)
  return snapshot
}
