/**
 * Períodos do gráfico: granularidades alinhadas ao calendário
 * (mês, bimestre, trimestre, quadrimestre, semestre, ano) + personalizado.
 * Datas "AAAA-MM-DD"; eventos de vários dias entram pela data de INÍCIO.
 */

export type Granularidade =
  | 'todos'
  | 'mes'
  | 'bimestre'
  | 'trimestre'
  | 'quadrimestre'
  | 'semestre'
  | 'ano'
  | 'custom'

export const GRAN_SIZE: Record<Exclude<Granularidade, 'todos' | 'custom'>, number> = {
  mes: 1,
  bimestre: 2,
  trimestre: 3,
  quadrimestre: 4,
  semestre: 6,
  ano: 12,
}

export const MESES_ABREV = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez']
export const MESES_FULL = [
  'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
  'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro',
]

/** Índice absoluto de meses desde o ano 0 (comparações e blocos). */
export function monthIdx(iso: string): number {
  return parseInt(iso.slice(0, 4), 10) * 12 + parseInt(iso.slice(5, 7), 10) - 1
}

export function idxToYM(idx: number): { y: number; m: number } {
  return { y: Math.floor(idx / 12), m: (idx % 12) + 1 }
}

export interface PeriodBlock {
  start: number
  end: number
}

/** Bloco de calendário (alignado a janeiro) que contém o mês `idx`. */
export function blockOf(idx: number, size: number): PeriodBlock {
  const yearStart = Math.floor(idx / 12) * 12
  const start = yearStart + Math.floor((idx - yearStart) / size) * size
  return { start, end: start + size - 1 }
}

export function blockValue(b: PeriodBlock): string {
  return `${b.start}-${b.end}`
}

/** Rótulo pt-BR do bloco. */
export function blockLabel(b: PeriodBlock, size: number): string {
  const s = idxToYM(b.start)
  const e = idxToYM(b.end)
  if (size === 12) return `${s.y}`
  if (size === 1) return `${MESES_FULL[s.m - 1]} ${s.y}`
  return `${MESES_ABREV[s.m - 1]}–${MESES_ABREV[e.m - 1]} ${s.y}`
}

export interface PeriodOption {
  value: string
  label: string
}

/**
 * Opções de período para uma granularidade, geradas a partir das datas
 * existentes (mais recente primeiro).
 */
export function periodOptions(dates: string[], gran: Granularidade): PeriodOption[] {
  if (gran === 'todos' || gran === 'custom') return []
  const size = GRAN_SIZE[gran]
  const blocks = new Map<number, PeriodBlock>()
  for (const d of dates) {
    if (!/^\d{4}-\d{2}/.test(d)) continue
    const b = blockOf(monthIdx(d), size)
    blocks.set(b.start, b)
  }
  return [...blocks.values()]
    .sort((a, b) => b.start - a.start)
    .map((b) => ({ value: blockValue(b), label: blockLabel(b, size) }))
}

export interface PeriodSelection {
  gran: Granularidade
  /** Valor do select específico (índices "start-end"). */
  block?: string | null
  /** Data personalizada (AAAA-MM-DD). */
  customIni?: string | null
  customFim?: string | null
}

/** A data (de início) cai no período selecionado? */
export function dateInPeriod(dataIso: string, sel: PeriodSelection): boolean {
  if (!dataIso) return false
  if (sel.gran === 'todos') return true
  if (sel.gran === 'custom') {
    const ini = sel.customIni ?? ''
    const fim = sel.customFim ?? ''
    return (!ini || dataIso >= ini) && (!fim || dataIso <= fim)
  }
  if (!sel.block) return true
  const idx = monthIdx(dataIso)
  const b = blockOf(idx, GRAN_SIZE[sel.gran])
  return blockValue(b) === sel.block
}
