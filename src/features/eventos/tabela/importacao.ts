/**
 * Import de eventos (.xlsx) com dois formatos (auto-detectados pelo cabeçalho):
 *
 * 1. TEMPLATE DO APP — mesmas colunas do export (um export válido é um import válido).
 *    Totais agregados viram lançamentos únicos editáveis depois:
 *    total transporte → 1 linha "Passagem"; total alimentação → 1 linha
 *    "Alimentação (importado)" (÷1 ×1); demais gastos → 1 linha.
 *
 * 2. PLANILHA LEGADA ("Ticket Médio"): Evento · gasto passagem · gasto uber ·
 *    gasto onibus · Valor · Data · Cartão · qnt cartão · pix · qnt pix ·
 *    dinheiro · qnt dinheiro. Linhas "TOTAL…" ou sem data são ignoradas.
 *    Linhas do MESMO evento em dias CONSECUTIVOS viram um único evento de
 *    vários dias (gastos contados uma vez — os do 1º dia; ganhos por dia
 *    viram lançamentos com obs = data do dia).
 *
 * Nada é gravado sem validação/preview (a página mostra o modal primeiro).
 */
import * as XLSX from 'xlsx'
import { normalizeSearch } from '../../../lib/search'
import { formatDateBR, parseCurrency, parseDate, parseNumber } from '../../../lib/excel'
import { newLineId } from '../data'
import type { Evento, LancamentoGanho, LinhaTransporte, TipoGanho } from '../types'

export type ImportFormat = 'template' | 'legado'

export interface ImportIssue {
  row: number
  message: string
}

export interface ImportDraft {
  /** Rótulo para exibição no preview. */
  label: string
  status: 'new' | 'duplicate'
  evento: Evento
}

export interface ImportParseResult {
  format: ImportFormat
  drafts: ImportDraft[]
  issues: ImportIssue[]
  /** Linhas TOTAL/vazias ignoradas. */
  ignored: number
}

type RawRow = Record<string, unknown>

function normRow(row: RawRow): Record<string, unknown> {
  const out: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(row)) {
    out[normalizeSearch(String(k).trim())] = v
  }
  return out
}

function nextDay(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number)
  const dt = new Date(Date.UTC(y, m - 1, d))
  dt.setUTCDate(dt.getUTCDate() + 1)
  return dt.toISOString().slice(0, 10)
}

async function readRows(file: File): Promise<Record<string, unknown>[]> {
  const buf = await file.arrayBuffer()
  const wb = XLSX.read(new Uint8Array(buf), { type: 'array' })
  const ws = wb.Sheets[wb.SheetNames[0]]
  if (!ws) throw new Error('Planilha sem abas.')
  return XLSX.utils.sheet_to_json(ws, { defval: null }) as Record<string, unknown>[]
}

function detectFormat(rows: Record<string, unknown>[]): ImportFormat {
  for (const raw of rows) {
    const keys = Object.keys(raw).map((k) => normalizeSearch(String(k).trim()))
    if (keys.length === 0) continue
    if (keys.includes('nome do evento')) return 'template'
    if (keys.includes('evento')) return 'legado'
    break
  }
  throw new Error(
    'Formato não reconhecido. Use um arquivo exportado pelo app ou a planilha "Ticket Médio" (coluna "Evento").',
  )
}

function ganhoRow(tipo: TipoGanho, valor: number, quantidade: number, obs?: string): LancamentoGanho | null {
  if (valor <= 0 && quantidade <= 0) return null
  return { id: newLineId('gn'), tipo, obs, valor, quantidade }
}

// ---------------------------------------------------------------------------
// Template do app
// ---------------------------------------------------------------------------
function parseTemplate(rows: Record<string, unknown>[], existing: Set<string>): {
  drafts: ImportDraft[]
  issues: ImportIssue[]
} {
  const drafts: ImportDraft[] = []
  const issues: ImportIssue[] = []

  rows.forEach((raw, i) => {
    const rowNo = i + 2 // +2: linha 1 é o cabeçalho
    const r = normRow(raw)
    const titulo = String(r['nome do evento'] ?? '').trim()
    const dataEvento = parseDate(r['data'])
    if (!titulo && !dataEvento) return // linha vazia
    if (!titulo) {
      issues.push({ row: rowNo, message: 'Sem nome do evento — linha ignorada.' })
      return
    }
    if (!dataEvento) {
      issues.push({ row: rowNo, message: `"${titulo}": data inválida ou ausente — linha ignorada.` })
      return
    }

    const totalTransporte = parseCurrency(r['total transporte'])
    const totalAlimentacao = parseCurrency(r['total alimentacao'])
    const demais = parseCurrency(r['demais gastos'])

    const transporte: LinhaTransporte[] = []
    if (totalTransporte > 0) {
      transporte.push({ id: newLineId('tr'), tipo: 'passagem', valor: totalTransporte, quantidade: 1 })
    }
    const alimentacao =
      totalAlimentacao > 0
        ? [{ id: newLineId('al'), descricao: 'Alimentação (importado)', valor: totalAlimentacao, quantidadeComprada: 1, utilizado: 1 }]
        : []
    const demaisGastos =
      demais > 0 ? [{ id: newLineId('dg'), descricao: 'Demais gastos (importado)', valor: demais }] : []

    const ganhos = [
      ganhoRow('dinheiro', parseCurrency(r['dinheiro (valor)']), parseNumber(r['dinheiro (vendas)'])),
      ganhoRow('pix', parseCurrency(r['pix (valor)']), parseNumber(r['pix (vendas)'])),
      ganhoRow('cartao', parseCurrency(r['cartao (valor)']), parseNumber(r['cartao (vendas)'])),
    ].filter((g): g is LancamentoGanho => g !== null)

    const dataFim = parseDate(r['data fim']) || null
    const evento: Evento = {
      categoria: String(r['categoria'] ?? '').trim(),
      titulo,
      dataEvento,
      dataFim: dataFim && dataFim !== dataEvento ? dataFim : null,
      local: String(r['local'] ?? '').trim() || null,
      valorEvento: parseCurrency(r['valor do evento']),
      transporte,
      alimentacao,
      demaisGastos,
      ganhos,
    }

    const key = `${normalizeSearch(titulo)}|${dataEvento}`
    drafts.push({
      label: `${titulo} · ${formatDateBR(dataEvento)}`,
      status: existing.has(key) ? 'duplicate' : 'new',
      evento,
    })
  })

  return { drafts, issues }
}

// ---------------------------------------------------------------------------
// Planilha legada "Ticket Médio"
// ---------------------------------------------------------------------------
interface LegacyEntry {
  titulo: string
  data: string
  valorEvento: number
  transporte: LinhaTransporte[]
  ganhos: LancamentoGanho[]
  rowNo: number
}

function parseLegacyRows(rows: Record<string, unknown>[]): {
  entries: LegacyEntry[]
  issues: ImportIssue[]
  ignored: number
} {
  const entries: LegacyEntry[] = []
  const issues: ImportIssue[] = []
  let ignored = 0

  rows.forEach((raw, i) => {
    const rowNo = i + 2
    const r = normRow(raw)
    const titulo = String(r['evento'] ?? '').trim()
    const data = parseDate(r['data'])
    if (!titulo && !data) return
    if (!titulo || titulo.toLowerCase().startsWith('total')) {
      ignored += 1
      return
    }
    if (!data) {
      issues.push({ row: rowNo, message: `"${titulo}": sem data — linha ignorada.` })
      return
    }

    const transporte: LinhaTransporte[] = []
    const passagem = parseCurrency(r['gasto passagem'])
    const uber = parseCurrency(r['gasto uber'])
    const onibus = parseCurrency(r['gasto onibus'])
    if (passagem > 0) transporte.push({ id: newLineId('tr'), tipo: 'passagem', valor: passagem, quantidade: 1 })
    if (uber > 0) transporte.push({ id: newLineId('tr'), tipo: 'uber', valor: uber })
    if (onibus > 0) transporte.push({ id: newLineId('tr'), tipo: 'onibus', valor: onibus, quantidade: 1 })

    const ganhos = [
      ganhoRow('cartao', parseCurrency(r['cartao']), parseNumber(r['qnt cartao'])),
      ganhoRow('pix', parseCurrency(r['pix']), parseNumber(r['qnt pix'])),
      ganhoRow('dinheiro', parseCurrency(r['dinheiro']), parseNumber(r['qnt dinheiro'])),
    ].filter((g): g is LancamentoGanho => g !== null)

    entries.push({ titulo, data, valorEvento: parseCurrency(r['valor']), transporte, ganhos, rowNo })
  })

  return { entries, issues, ignored }
}

function mergeLegacy(entries: LegacyEntry[], existing: Set<string>): ImportDraft[] {
  const drafts: ImportDraft[] = []

  for (const entry of entries) {
    const last = drafts[drafts.length - 1]
    const lastKey = last ? normalizeSearch(last.evento.titulo) : ''
    const sameEvent = Boolean(last) && lastKey === normalizeSearch(entry.titulo)
    const lastEnd = last?.evento.dataFim ?? last?.evento.dataEvento ?? ''
    const consecutive = sameEvent && nextDay(lastEnd) === entry.data

    if (last && consecutive) {
      // Mesmo evento, dia seguinte → funde (gastos do 1º dia; ganhos por dia).
      last.evento.dataFim = entry.data
      for (const g of entry.ganhos) {
        last.evento.ganhos = [...(last.evento.ganhos ?? []), { ...g, id: newLineId('gn'), obs: formatDateBR(entry.data) }]
      }
      // obs do 1º dia (lançamentos sem obs recebem a data de início)
      last.evento.ganhos = (last.evento.ganhos ?? []).map((g) =>
        g.obs ? g : { ...g, obs: formatDateBR(last.evento.dataEvento) },
      )
      last.label = `${entry.titulo} · ${formatDateBR(last.evento.dataEvento)}–${formatDateBR(entry.data)}`
      continue
    }

    const evento: Evento = {
      categoria: '', // definida no diálogo de importação
      titulo: entry.titulo,
      dataEvento: entry.data,
      dataFim: null,
      local: null,
      valorEvento: entry.valorEvento,
      transporte: entry.transporte,
      alimentacao: [],
      demaisGastos: [],
      ganhos: entry.ganhos,
    }
    const key = `${normalizeSearch(entry.titulo)}|${entry.data}`
    drafts.push({
      label: `${entry.titulo} · ${formatDateBR(entry.data)}`,
      status: existing.has(key) ? 'duplicate' : 'new',
      evento,
    })
  }

  return drafts
}

// ---------------------------------------------------------------------------
// API pública
// ---------------------------------------------------------------------------

/** Faz o parse + validação dry-run. Não grava nada. */
export async function parseImportFile(
  file: File,
  existingEventos: { titulo: string; dataEvento: string }[],
): Promise<ImportParseResult> {
  const rows = await readRows(file)
  if (rows.length === 0) throw new Error('Planilha vazia.')
  const format = detectFormat(rows)
  const existing = new Set(
    existingEventos.map((e) => `${normalizeSearch(e.titulo)}|${e.dataEvento}`),
  )

  if (format === 'template') {
    const { drafts, issues } = parseTemplate(rows, existing)
    return { format, drafts, issues, ignored: 0 }
  }

  const { entries, issues, ignored } = parseLegacyRows(rows)
  const drafts = mergeLegacy(entries, existing)
  return { format, drafts, issues, ignored }
}
