/**
 * Cálculos derivados do evento — NUNCA salvar derivados no Firestore.
 * Defensivo: documentos podem ter arrays ausentes → sempre `?? []`.
 */
import type {
  Evento,
  LancamentoGanho,
  LinhaAlimentacao,
  LinhaDemaisGastos,
  LinhaTransporte,
  TipoGanho,
  TipoTransporte,
} from './types'

/** Total de uma linha de transporte. Uber: valor. Passagem/ônibus: valor × quantidade. */
export function totalLinhaTransporte(l: LinhaTransporte): number {
  const valor = l.valor ?? 0
  if (l.tipo === 'uber') return valor
  return valor * (l.quantidade ?? 1)
}

/** Total de uma linha de alimentação: (valor ÷ qtd comprada) × utilizado. */
export function totalLinhaAlimentacao(l: LinhaAlimentacao): number {
  const comprada = l.quantidadeComprada ?? 0
  if (comprada <= 0) return 0
  return ((l.valor ?? 0) / comprada) * (l.utilizado ?? 0)
}

export const TIPOS_TRANSPORTE: TipoTransporte[] = ['uber', 'passagem', 'onibus']

export const LABEL_TRANSPORTE: Record<TipoTransporte, string> = {
  uber: 'Uber',
  passagem: 'Passagem',
  onibus: 'Ônibus',
}

export const TIPOS_GANHO: TipoGanho[] = ['dinheiro', 'pix', 'cartao']

export const LABEL_GANHO: Record<TipoGanho, string> = {
  dinheiro: 'Dinheiro',
  pix: 'Pix',
  cartao: 'Cartão',
}

export interface TotaisPorTipoTransporte {
  /** Soma por tipo (dois Ubers viram uma soma só). */
  porTipo: Record<TipoTransporte, number>
  /** Nº de lançamentos por tipo (para exibir "(2 lançamentos)"). */
  contagens: Record<TipoTransporte, number>
  total: number
}

export function totaisTransporte(evento: Evento): TotaisPorTipoTransporte {
  const porTipo: Record<TipoTransporte, number> = { uber: 0, passagem: 0, onibus: 0 }
  const contagens: Record<TipoTransporte, number> = { uber: 0, passagem: 0, onibus: 0 }
  let total = 0
  for (const l of evento.transporte ?? []) {
    const t = totalLinhaTransporte(l)
    porTipo[l.tipo] = (porTipo[l.tipo] ?? 0) + t
    contagens[l.tipo] = (contagens[l.tipo] ?? 0) + 1
    total += t
  }
  return { porTipo, contagens, total }
}

export interface GanhosPorForma {
  valor: number
  quantidade: number
  /** Nº de lançamentos da forma. */
  lancamentos: number
}

export interface TotaisGanhos {
  porForma: Record<TipoGanho, GanhosPorForma>
  totalGanho: number
  totalVendas: number
  ticketMedio: number
}

export function totaisGanhos(ganhos: LancamentoGanho[] | null | undefined): TotaisGanhos {
  const porForma: Record<TipoGanho, GanhosPorForma> = {
    dinheiro: { valor: 0, quantidade: 0, lancamentos: 0 },
    pix: { valor: 0, quantidade: 0, lancamentos: 0 },
    cartao: { valor: 0, quantidade: 0, lancamentos: 0 },
  }
  let totalGanho = 0
  let totalVendas = 0
  for (const l of ganhos ?? []) {
    const forma = porForma[l.tipo]
    if (!forma) continue
    forma.valor += l.valor ?? 0
    forma.quantidade += l.quantidade ?? 0
    forma.lancamentos += 1
    totalGanho += l.valor ?? 0
    totalVendas += l.quantidade ?? 0
  }
  return {
    porForma,
    totalGanho,
    totalVendas,
    ticketMedio: totalVendas > 0 ? totalGanho / totalVendas : 0,
  }
}

export interface ResumoEvento {
  valorEvento: number
  transporte: TotaisPorTipoTransporte
  /** Item a item (para o resumo lateral). */
  alimentacaoItens: { descricao: string; total: number }[]
  totalAlimentacao: number
  /** Item a item. */
  demaisItens: { descricao: string; total: number }[]
  totalDemais: number
  totalGasto: number
  ganhos: TotaisGanhos
  lucroLiquido: number
}

/** Resumo completo do evento — usado no form (lateral), detalhe, cards, tabela, export e gráficos. */
export function resumoEvento(evento: Evento): ResumoEvento {
  const transporte = totaisTransporte(evento)
  const alimentacaoItens = (evento.alimentacao ?? []).map((l: LinhaAlimentacao) => ({
    descricao: l.descricao || '—',
    total: totalLinhaAlimentacao(l),
  }))
  const totalAlimentacao = alimentacaoItens.reduce((s, i) => s + i.total, 0)
  const demaisItens = (evento.demaisGastos ?? []).map((l: LinhaDemaisGastos) => ({
    descricao: l.descricao || '—',
    total: l.valor ?? 0,
  }))
  const totalDemais = demaisItens.reduce((s, i) => s + i.total, 0)
  const valorEvento = evento.valorEvento ?? 0
  const totalGasto = valorEvento + transporte.total + totalAlimentacao + totalDemais
  const ganhos = totaisGanhos(evento.ganhos)
  return {
    valorEvento,
    transporte,
    alimentacaoItens,
    totalAlimentacao,
    demaisItens,
    totalDemais,
    totalGasto,
    ganhos,
    lucroLiquido: ganhos.totalGanho - totalGasto,
  }
}

/** Evento tem data de término válida e diferente do início? */
export function isMultiDia(evento: Pick<Evento, 'dataEvento' | 'dataFim'>): boolean {
  return Boolean(evento.dataFim && evento.dataFim !== evento.dataEvento)
}
