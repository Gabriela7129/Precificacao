import { Copy, Trash2 } from 'lucide-react'
import { Badge, Card } from '../../components/ui'
import { formatBRL, formatDateRange } from '../../lib/format'
import { resumoEvento } from './calculations'
import type { Evento, WithId } from './types'

export interface EventCardProps {
  evento: WithId<Evento>
  onClick: () => void
  onDuplicate: () => void
  onDelete: () => void
}

/**
 * Card canônico de evento: título + ações (duplicar/excluir), badge de
 * categoria, data(s) · local, totais em preto e lucro líquido em rosa.
 */
export function EventCard({ evento, onClick, onDuplicate, onDelete }: EventCardProps) {
  const r = resumoEvento(evento)
  const meta = [formatDateRange(evento.dataEvento, evento.dataFim), evento.local]
    .filter(Boolean)
    .join(' · ')

  return (
    <Card onClick={onClick}>
      <div className="flex justify-between items-start gap-3 mb-2">
        <div className="min-w-0">
          <h3 className="font-semibold text-lg text-gray-900 truncate">{evento.titulo}</h3>
        </div>
        <div className="flex items-center gap-2 flex-shrink-0">
          <button
            type="button"
            aria-label="Duplicar evento"
            title="Duplicar evento"
            className="p-1.5 rounded-lg text-gray-500 hover:bg-rose-100 hover:text-rose-600 transition"
            onClick={(e) => {
              e.stopPropagation()
              onDuplicate()
            }}
          >
            <Copy className="w-4 h-4" />
          </button>
          <button
            type="button"
            aria-label="Excluir evento"
            title="Excluir evento"
            className="p-1.5 rounded-lg text-gray-500 hover:bg-rose-100 hover:text-red-600 transition"
            onClick={(e) => {
              e.stopPropagation()
              onDelete()
            }}
          >
            <Trash2 className="w-4 h-4" />
          </button>
        </div>
      </div>
      {evento.categoria && (
        <div className="mb-3">
          <Badge variant="rose">{evento.categoria}</Badge>
        </div>
      )}
      <p className="text-sm text-gray-500 mb-4">{meta || '—'}</p>
      <div className="space-y-2 text-sm">
        <div className="flex justify-between">
          <span className="text-gray-600">Total gasto</span>
          <span className="font-medium text-gray-900">{formatBRL(r.totalGasto)}</span>
        </div>
        <div className="flex justify-between">
          <span className="text-gray-600">Total ganho</span>
          <span className="font-medium text-gray-900">{formatBRL(r.ganhos.totalGanho)}</span>
        </div>
        <div className="flex justify-between">
          <span className="text-gray-600">Ticket médio</span>
          <span className="font-medium text-gray-900">{formatBRL(r.ganhos.ticketMedio)}</span>
        </div>
        <div className="flex justify-between items-end border-t border-rose-100 pt-2 mt-2">
          <span className="text-gray-600">Lucro líquido</span>
          <span className="text-xl font-bold text-rose-500">{formatBRL(r.lucroLiquido)}</span>
        </div>
      </div>
    </Card>
  )
}
