import { useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { ArrowLeft, CalendarDays, Copy, Pencil, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import {
  Badge,
  Button,
  Card,
  ConfirmDialog,
  EmptyState,
  Skeleton,
} from '../../components/ui'
import { formatBRL, formatDateRange } from '../../lib/format'
import { LABEL_GANHO, LABEL_TRANSPORTE, resumoEvento, totalLinhaAlimentacao, totalLinhaTransporte } from './calculations'
import { deleteEvento, duplicateEvento, useEvento } from './data'

/** /eventos/:id — card detalhado do evento. */
export function EventoDetalhePage() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const { data: evento, loading, error } = useEvento(id)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [busy, setBusy] = useState(false)

  if (loading) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-10 w-64" />
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 space-y-6">
            <Skeleton className="h-40 w-full" />
            <Skeleton className="h-56 w-full" />
          </div>
          <Skeleton className="h-72 w-full" />
        </div>
      </div>
    )
  }

  if (error || !evento) {
    return (
      <EmptyState
        icon={CalendarDays}
        title="Evento não encontrado"
        description="O evento pode ter sido excluído em outro dispositivo."
        actionLabel="Voltar para eventos"
        onAction={() => navigate('/eventos')}
      />
    )
  }

  const r = resumoEvento(evento)

  const handleDuplicate = async () => {
    if (busy) return
    setBusy(true)
    try {
      const newId = await duplicateEvento(evento)
      toast.success('Evento duplicado.')
      navigate(`/eventos/${newId}`)
    } catch (err) {
      // eslint-disable-next-line no-console
      console.error('[evento] duplicar:', err)
      toast.error('Não foi possível duplicar o evento.')
    } finally {
      setBusy(false)
    }
  }

  const handleDelete = async () => {
    if (busy) return
    setBusy(true)
    try {
      await deleteEvento(evento.id)
      toast.success('Evento excluído.')
      navigate('/eventos')
    } catch (err) {
      // eslint-disable-next-line no-console
      console.error('[evento] excluir:', err)
      toast.error('Não foi possível excluir o evento.')
      setBusy(false)
    }
  }

  const transporte = evento.transporte ?? []
  const alimentacao = evento.alimentacao ?? []
  const demais = evento.demaisGastos ?? []
  const ganhos = evento.ganhos ?? []

  return (
    <>
      <div className="flex flex-wrap items-center gap-3 mb-6">
        <button
          type="button"
          onClick={() => navigate('/eventos')}
          className="p-2 hover:bg-rose-100 rounded-lg text-gray-600"
          aria-label="Voltar"
        >
          <ArrowLeft className="w-5 h-5" />
        </button>
        <h1 className="text-2xl font-bold text-gray-900">{evento.titulo}</h1>
        {evento.categoria && <Badge variant="rose">{evento.categoria}</Badge>}
        <Badge variant="amber">{formatDateRange(evento.dataEvento, evento.dataFim)}</Badge>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 space-y-6">
          <Card>
            <h3 className="font-semibold text-gray-900 mb-4">Informações</h3>
            <div className="space-y-2 text-sm">
              <div className="flex justify-between">
                <span className="text-gray-600">Categoria</span>
                <span className="font-medium">{evento.categoria || '—'}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-gray-600">Data do evento</span>
                <span className="font-medium">{formatDateRange(evento.dataEvento, evento.dataFim)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-gray-600">Local</span>
                <span className="font-medium">{evento.local || '—'}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-gray-600">Valor do evento</span>
                <span className="font-medium">{formatBRL(r.valorEvento)}</span>
              </div>
            </div>
          </Card>

          <Card>
            <h3 className="font-semibold text-gray-900 mb-4">Transporte</h3>
            {transporte.length === 0 ? (
              <p className="text-sm text-gray-400 px-1">Nenhum lançamento.</p>
            ) : (
              <div className="space-y-3">
                {transporte.map((l) => (
                  <div key={l.id} className="flex justify-between items-center p-3 bg-rose-50 rounded-xl">
                    <div>
                      <p className="font-medium text-sm">{LABEL_TRANSPORTE[l.tipo]}</p>
                      {l.tipo !== 'uber' && (l.quantidade ?? 1) !== 1 && (
                        <p className="text-xs text-gray-500">
                          {(l.quantidade ?? 1)} × {formatBRL(l.valor ?? 0)}
                        </p>
                      )}
                    </div>
                    <span className="font-medium text-sm">{formatBRL(totalLinhaTransporte(l))}</span>
                  </div>
                ))}
                <div className="flex justify-between text-sm font-semibold pt-1">
                  <span>Subtotal</span>
                  <span>{formatBRL(r.transporte.total)}</span>
                </div>
              </div>
            )}
          </Card>

          <Card>
            <h3 className="font-semibold text-gray-900 mb-4">Alimentação</h3>
            {alimentacao.length === 0 ? (
              <p className="text-sm text-gray-400 px-1">Nenhum lançamento.</p>
            ) : (
              <div className="space-y-3">
                {alimentacao.map((l) => (
                  <div key={l.id} className="flex justify-between items-center p-3 bg-amber-50 rounded-xl">
                    <div>
                      <p className="font-medium text-sm">{l.descricao}</p>
                      <p className="text-xs text-gray-500">
                        {formatBRL(l.valor ?? 0)} ÷ {l.quantidadeComprada ?? 0} comprados × {l.utilizado ?? 0} utilizados
                      </p>
                    </div>
                    <span className="font-medium text-sm">{formatBRL(totalLinhaAlimentacao(l))}</span>
                  </div>
                ))}
                <div className="flex justify-between text-sm font-semibold pt-1">
                  <span>Subtotal</span>
                  <span>{formatBRL(r.totalAlimentacao)}</span>
                </div>
              </div>
            )}
          </Card>

          <Card>
            <h3 className="font-semibold text-gray-900 mb-4">Demais gastos</h3>
            {demais.length === 0 ? (
              <p className="text-sm text-gray-400 px-1">Nenhum lançamento.</p>
            ) : (
              <div className="space-y-3">
                {demais.map((l) => (
                  <div key={l.id} className="flex justify-between items-center p-3 bg-rose-50 rounded-xl">
                    <p className="font-medium text-sm">{l.descricao}</p>
                    <span className="font-medium text-sm">{formatBRL(l.valor ?? 0)}</span>
                  </div>
                ))}
              </div>
            )}
          </Card>

          <Card>
            <h3 className="font-semibold text-gray-900 mb-4">Ganhos</h3>
            {ganhos.length === 0 ? (
              <p className="text-sm text-gray-400 px-1">Nenhum lançamento.</p>
            ) : (
              <div className="space-y-3">
                {ganhos.map((l) => (
                  <div key={l.id} className="flex justify-between items-center p-3 bg-amber-50 rounded-xl">
                    <div>
                      <p className="font-medium text-sm">
                        {LABEL_GANHO[l.tipo]}
                        {l.obs ? ` · ${l.obs}` : ''}
                      </p>
                      <p className="text-xs text-gray-500">
                        {l.quantidade ?? 0} {l.quantidade === 1 ? 'venda' : 'vendas'}
                      </p>
                    </div>
                    <span className="font-medium text-sm">{formatBRL(l.valor ?? 0)}</span>
                  </div>
                ))}
                <div className="flex justify-between text-sm font-semibold pt-1">
                  <span>Total · {r.ganhos.totalVendas} vendas</span>
                  <span>{formatBRL(r.ganhos.totalGanho)}</span>
                </div>
              </div>
            )}
          </Card>
        </div>

        <div className="space-y-6">
          <Card>
            <h3 className="font-semibold text-gray-900 mb-4">Resumo</h3>
            <div className="space-y-2 text-sm">
              <div className="flex justify-between">
                <span className="text-gray-600">Total gasto</span>
                <span className="font-bold text-gray-900">{formatBRL(r.totalGasto)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-gray-600">Total ganho</span>
                <span className="font-bold text-gray-900">{formatBRL(r.ganhos.totalGanho)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-gray-600">Qtd total vendida</span>
                <span className="font-medium">{r.ganhos.totalVendas}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-gray-600">Ticket médio</span>
                <span className="font-medium text-gray-900">{formatBRL(r.ganhos.ticketMedio)}</span>
              </div>
              <div className="flex justify-between border-t border-rose-100 pt-3 mt-2 text-lg font-bold">
                <span>Lucro líquido</span>
                <span className="text-rose-500">{formatBRL(r.lucroLiquido)}</span>
              </div>
            </div>
          </Card>

          <Card>
            <h3 className="font-semibold text-gray-900 mb-4">Ações</h3>
            <div className="space-y-2">
              <Button className="w-full" onClick={() => navigate(`/eventos/${evento.id}/editar`)}>
                <Pencil className="w-4 h-4" />
                Editar evento
              </Button>
              <Button variant="secondary" className="w-full" onClick={() => void handleDuplicate()} disabled={busy}>
                <Copy className="w-4 h-4" />
                Duplicar evento
              </Button>
              <Button
                variant="secondary"
                className="w-full text-rose-500"
                onClick={() => setConfirmDelete(true)}
                disabled={busy}
              >
                <Trash2 className="w-4 h-4" />
                Excluir evento
              </Button>
            </div>
          </Card>
        </div>
      </div>

      <ConfirmDialog
        open={confirmDelete}
        onClose={() => setConfirmDelete(false)}
        onConfirm={() => void handleDelete()}
        title="Excluir evento?"
        body={`O evento "${evento.titulo}" será excluído definitivamente. Esta ação não pode ser desfeita.`}
        loading={busy}
      />
    </>
  )
}
