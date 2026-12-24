import { FIXED_WORKSPACE_ID } from '../../lib/workspace'

export const scoped = ['settings', 'marketplaces', 'lightTools', 'heavyAssets', 'supplyCategories',
  'supplies', 'supplyEntries', 'semiFinishedComponents', 'products'] as const
export const collections = ['workspaces', ...scoped, 'eventos', 'categorias'] as const
export type Collection = typeof collections[number]
export type Fields = Record<string, Record<string, unknown>>
export type Document = { name: string; fields?: Fields; createTime?: string; updateTime?: string }
export type Snapshot = {
  version: 1
  project: string
  readTime: string
  groups: Record<Collection, Document[]>
  counts: Record<string, number>
}
export const rootFor = (project: string) => `projects/${project}/databases/(default)/documents`
export const workspaceName = (project: string) => `${rootFor(project)}/workspaces/${FIXED_WORKSPACE_ID}`
export const maxBytes = 64 * 1024 * 1024
const encoder = new TextEncoder()
// Formato fechado: não aceitamos algoritmos ou custo de derivação vindos do arquivo.
const header = encoder.encode('LAETI/1 PBKDF2-SHA256/600000 AES256-GCM/128\n')
const offset = header.length + 16 + 12
const incompatible = 'Arquivo incompatível, incompleto ou fora do espaço Laeti.'
export class BackupError extends Error {}

async function derive(password: string, salt: Uint8Array<ArrayBuffer>) {
  if (!globalThis.crypto?.subtle) throw new BackupError('Use um navegador atualizado com HTTPS.')
  if (!password.trim()) throw new BackupError('Informe a senha.')
  const base = await crypto.subtle.importKey('raw', encoder.encode(password), 'PBKDF2', false, ['deriveKey'])
  return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', iterations: 600000, salt },
    base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'])
}

export async function seal(snapshot: Snapshot, password: string) {
  inspect(snapshot, snapshot.project)
  if (password.trim().length < 12) throw new BackupError('Escolha uma senha com pelo menos 12 caracteres.')
  const data = encoder.encode(JSON.stringify(snapshot))
  if (data.length + offset + 16 > maxBytes) throw new BackupError('Cópia maior que 64 MiB. Peça ajuda técnica.')
  const salt = crypto.getRandomValues(new Uint8Array(16))
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const key = await derive(password, salt)
  const encrypted = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: header, tagLength: 128 }, key, data)
  const file = new Uint8Array(offset + encrypted.byteLength)
  file.set(header)
  file.set(salt, header.length)
  file.set(iv, offset - 12)
  file.set(new Uint8Array(encrypted), offset)
  return file
}

export async function openBackup(file: Uint8Array<ArrayBuffer>, password: string, project: string): Promise<Snapshot> {
  if (file.length <= offset + 16 || file.length > maxBytes || !header.every((v, i) => file[i] === v)) {
    throw new BackupError(incompatible)
  }
  const key = await derive(password, file.subarray(header.length, offset - 12))
  const iv = file.subarray(offset - 12, offset)
  const bytes = await crypto.subtle.decrypt({ name: 'AES-GCM', iv, additionalData: header, tagLength: 128 },
    key, file.subarray(offset)).catch(() => { throw new BackupError('Senha incorreta ou arquivo danificado.') })
  const snapshot = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes))
  inspect(snapshot, project)
  return snapshot
}

function check(ok: unknown): asserts ok {
  if (!ok) throw new BackupError(incompatible)
}
function record(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value)
}
function keys(value: unknown, allowed: readonly string[]) {
  return record(value) && Object.keys(value).every(k => allowed.includes(k))
}
export function timestamp(value: unknown): value is string {
  return typeof value === 'string' && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d{1,9})?Z$/.test(value)
    && Number.isFinite(Date.parse(value))
}
const references = new Map<string, Collection>([
  ['supplyId', 'supplies'], ['componentId', 'semiFinishedComponents'], ['assetId', 'heavyAssets'],
  ['toolId', 'lightTools'], ['categoryId', 'supplyCategories'], ['marketplaceId', 'marketplaces'],
])

const label: Record<Collection, string> = {
  workspaces: 'Espaço de trabalho', settings: 'Configurações', marketplaces: 'Marketplace',
  lightTools: 'Material leve', heavyAssets: 'Ativo pesado', supplyCategories: 'Categoria de insumo',
  supplies: 'Insumo', supplyEntries: 'Entrada de estoque', semiFinishedComponents: 'Componente ou embalagem',
  products: 'Produto', eventos: 'Evento', categorias: 'Categoria de evento',
}
function describeRecord(key: Collection, doc: Document) {
  const f = doc.fields ?? {}
  const name = f.name?.stringValue ?? f.titulo?.stringValue ?? f.nome?.stringValue
  const parts = [label[key]]
  if (typeof name === 'string' && name) parts.push(name)
  if (key === 'supplyEntries' && typeof f.date?.stringValue === 'string') {
    parts.push(f.date.stringValue.replace(/^(\d{4})-(\d{2})-(\d{2})$/, '$3/$2/$1'))
  }
  if (key === 'products' || key === 'semiFinishedComponents') {
    const version = f.version?.integerValue ?? f.version?.doubleValue
    if (typeof version === 'string' || typeof version === 'number') parts.push(`v${version}`)
    if (typeof f.isArchived?.booleanValue === 'boolean') parts.push(f.isArchived.booleanValue ? 'arquivado' : 'ativo')
  }
  return `${parts.join(' · ')} (ID: ${doc.name.split('/').at(-1)})`
}

// Validar sem converter o documento REST: int64, datas e mapas legados continuam intactos.
function visit(value: unknown, depth: number, link: (field: string, id: string) => void, field = '') {
  check(depth <= 22 && record(value) && Object.keys(value).length === 1)
  const [kind, raw] = Object.entries(value)[0]
  switch (kind) {
    case 'stringValue':
      check(typeof raw === 'string')
      link(field, raw)
      break
    case 'integerValue':
      check(typeof raw === 'string' && /^-?\d{1,19}$/.test(raw) && BigInt.asIntN(64, BigInt(raw)) === BigInt(raw))
      break
    case 'doubleValue': check(Number.isFinite(raw) || ['NaN', 'Infinity', '-Infinity'].includes(raw as string)); break
    case 'booleanValue': check(typeof raw === 'boolean'); break
    case 'nullValue': check(raw === null); break
    case 'timestampValue': check(timestamp(raw)); break
    case 'bytesValue': check(typeof raw === 'string' && /^[A-Za-z0-9+/]*={0,2}$/.test(raw) && raw.length % 4 === 0); break
    case 'referenceValue': check(typeof raw === 'string' && /^projects\/[^/]+\/databases\/[^/]+\/documents(\/[^/]+\/[^/]+)+$/.test(raw)); break
    case 'geoPointValue':
      check(record(raw) && keys(raw, ['latitude', 'longitude']))
      check(typeof raw.latitude === 'number' && Math.abs(raw.latitude) <= 90 &&
        typeof raw.longitude === 'number' && Math.abs(raw.longitude) <= 180)
      break
    case 'arrayValue':
      check(record(raw) && keys(raw, ['values']) && (raw.values === undefined || Array.isArray(raw.values)))
      for (const item of raw.values ?? []) visit(item, depth + 1, link)
      break
    case 'mapValue':
      check(record(raw) && keys(raw, ['fields']) && (raw.fields === undefined || record(raw.fields)))
      for (const [key, item] of Object.entries(raw.fields ?? {})) visit(item, depth + 1, link, key)
      break
    default: throw new BackupError(incompatible)
  }
}

export function inspect(snapshot: Snapshot, project: string): string[] {
  check(keys(snapshot, ['version', 'project', 'readTime', 'groups', 'counts']))
  const { groups, counts, readTime } = snapshot
  check(snapshot.version === 1 && project && snapshot.project === project && timestamp(readTime))
  check(keys(groups, collections) && keys(counts, collections) && groups.workspaces?.length === 1)
  const names = new Set<string>()
  const warnings = new Set<string>()
  for (const key of collections) {
    check(Array.isArray(groups[key]) && groups[key].length === counts[key])
    const prefix = `${rootFor(project)}/${key}/`
    for (const doc of groups[key]) {
      check(keys(doc, ['name', 'fields', 'createTime', 'updateTime']) && typeof doc.name === 'string')
      check(doc.name.startsWith(prefix) && /^[^/]+$/.test(doc.name.slice(prefix.length)) && !names.has(doc.name))
      check(doc.createTime === undefined || timestamp(doc.createTime))
      check(doc.updateTime === undefined || timestamp(doc.updateTime))
      check(doc.fields === undefined || record(doc.fields))
      if (key === 'workspaces') check(doc.name === workspaceName(project))
      if (scoped.some(k => k === key)) check(doc.fields?.workspaceId?.stringValue === FIXED_WORKSPACE_ID)
      names.add(doc.name)
    }
  }
  const categories = new Set(groups.categorias.map(d => d.fields?.nome?.stringValue))
  for (const key of collections) {
    for (const doc of groups[key]) {
      visit({ mapValue: { fields: doc.fields } }, 0, (field, id) => {
        const target = references.get(field)
        if (target && id && !names.has(`${rootFor(project)}/${target}/${id}`)) {
          warnings.add(`${describeRecord(key, doc)} → ${label[target]} ausente na cópia (ID: ${id}).`)
        }
        if (key === 'eventos' && field === 'categoria' && id && !categories.has(id)) {
          warnings.add(`${describeRecord(key, doc)} → Categoria ausente na cópia: ${id}.`)
        }
      })
      if (key === 'supplyEntries' && !doc.fields?.supplyId?.stringValue) warnings.add(`${describeRecord(key, doc)} → Insumo não informado.`)
    }
  }
  return [...warnings]
}
