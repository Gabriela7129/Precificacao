/**
 * Export da tabela de eventos (.xlsx) — mesmas colunas usadas pelo import
 * (template do app), incluindo "Data fim" para round-trip de eventos de
 * vários dias.
 */
import { downloadExcel, type WorksheetColumn } from '../../../lib/excel'
import { formatDateBR } from '../../../lib/excel'
import { resumoEvento } from '../calculations'
import type { Evento, WithId } from '../types'

export interface ExportRow {
  nome: string
  categoria: string
  data: string
  dataFim: string
  local: string
  valorEvento: number
  totalTransporte: number
  totalAlimentacao: number
  demaisGastos: number
  totalGasto: number
  dinheiroValor: number
  dinheiroVendas: number
  pixValor: number
  pixVendas: number
  cartaoValor: number
  cartaoVendas: number
  totalGanho: number
  ticketMedio: number
  lucroLiquido: number
}

export function buildExportRows(eventos: WithId<Evento>[]): ExportRow[] {
  return eventos.map((ev) => {
    const r = resumoEvento(ev)
    const round2 = (v: number) => Math.round(v * 100) / 100
    return {
      nome: ev.titulo,
      categoria: ev.categoria ?? '',
      data: ev.dataEvento,
      dataFim: ev.dataFim ?? '',
      local: ev.local ?? '',
      valorEvento: round2(r.valorEvento),
      totalTransporte: round2(r.transporte.total),
      totalAlimentacao: round2(r.totalAlimentacao),
      demaisGastos: round2(r.totalDemais),
      totalGasto: round2(r.totalGasto),
      dinheiroValor: round2(r.ganhos.porForma.dinheiro.valor),
      dinheiroVendas: r.ganhos.porForma.dinheiro.quantidade,
      pixValor: round2(r.ganhos.porForma.pix.valor),
      pixVendas: r.ganhos.porForma.pix.quantidade,
      cartaoValor: round2(r.ganhos.porForma.cartao.valor),
      cartaoVendas: r.ganhos.porForma.cartao.quantidade,
      totalGanho: round2(r.ganhos.totalGanho),
      ticketMedio: round2(r.ganhos.ticketMedio),
      lucroLiquido: round2(r.lucroLiquido),
    }
  })
}

const round = (v: unknown): number => Math.round(Number(v ?? 0) * 100) / 100

export const EXPORT_COLUMNS: WorksheetColumn<ExportRow>[] = [
  { header: 'Nome do evento', key: 'nome', width: 30 },
  { header: 'Categoria', key: 'categoria', width: 14 },
  { header: 'Data', key: 'data', width: 12, format: (v) => formatDateBR(v) },
  { header: 'Data fim', key: 'dataFim', width: 12, format: (v) => (v ? formatDateBR(v) : '') },
  { header: 'Local', key: 'local', width: 22 },
  { header: 'Valor do evento', key: 'valorEvento', width: 14, format: (v) => round(v) },
  { header: 'Total transporte', key: 'totalTransporte', width: 14, format: (v) => round(v) },
  { header: 'Total alimentação', key: 'totalAlimentacao', width: 15, format: (v) => round(v) },
  { header: 'Demais gastos', key: 'demaisGastos', width: 14, format: (v) => round(v) },
  { header: 'Total gasto', key: 'totalGasto', width: 13, format: (v) => round(v) },
  { header: 'Dinheiro (valor)', key: 'dinheiroValor', width: 15, format: (v) => round(v) },
  { header: 'Dinheiro (vendas)', key: 'dinheiroVendas', width: 16 },
  { header: 'Pix (valor)', key: 'pixValor', width: 12, format: (v) => round(v) },
  { header: 'Pix (vendas)', key: 'pixVendas', width: 12 },
  { header: 'Cartão (valor)', key: 'cartaoValor', width: 14, format: (v) => round(v) },
  { header: 'Cartão (vendas)', key: 'cartaoVendas', width: 15 },
  { header: 'Total ganho', key: 'totalGanho', width: 13, format: (v) => round(v) },
  { header: 'Ticket médio', key: 'ticketMedio', width: 13, format: (v) => round(v) },
  { header: 'Lucro líquido', key: 'lucroLiquido', width: 13, format: (v) => round(v) },
]

export function exportEventos(eventos: WithId<Evento>[]): void {
  const today = new Date().toISOString().slice(0, 10)
  downloadExcel(`eventos-${today}.xlsx`, 'Eventos', buildExportRows(eventos), EXPORT_COLUMNS)
}
