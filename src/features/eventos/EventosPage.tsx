import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { CalendarDays } from 'lucide-react'
import { toast } from 'sonner'
import {
  Button,
  CardsSkeleton,
  ConfirmDialog,
  EmptyState,
  PageHeader,
  SearchInput,
} from '../../components/ui'
import { matchesSearch } from '../../lib/search'
import { deleteEvento, duplicateEvento, sortEventosByDateDesc, useEventos } from './data'
import { EventCard } from './EventCard'

/** /eventos — Visualização 1: lista em cards com busca por nome. */
export function EventosPage() {
  const navigate = useNavigate()
  const { data: eventos, loading, error } = useEventos()
  const [search, setSearch] = useState('')
  const [pendingDelete, setPendingDelete] = useState<{ id: string; titulo: string } | null>(null)
  const [busyId, setBusyId] = useState<string | null>(null)

  const filtered = useMemo(() => {
    const list = sortEventosByDateDesc(eventos).filter((e) => matchesSearch(e.titulo, search))
    return list
  }, [eventos, search])

  const handleDuplicate = async (id: string) => {
    if (busyId) return
    setBusyId(id)
    try {
      await duplicateEvento(eventos.find((e) => e.id === id)!)
      toast.success('Evento duplicado.')
    } catch (err) {
      // eslint-disable-next-line no-console
      console.error('[eventos] duplicar:', err)
      toast.error('Não foi possível duplicar o evento.')
    } finally {
      setBusyId(null)
    }
  }

  const handleDelete = async () => {
    if (!pendingDelete || busyId) return
    setBusyId(pendingDelete.id)
    try {
      await deleteEvento(pendingDelete.id)
      toast.success('Evento excluído.')
      setPendingDelete(null)
    } catch (err) {
      // eslint-disable-next-line no-console
      console.error('[eventos] excluir:', err)
      toast.error('Não foi possível excluir o evento.')
    } finally {
      setBusyId(null)
    }
  }

  if (loading) {
    return (
      <>
        <PageHeader title="Eventos" />
        <CardsSkeleton />
      </>
    )
  }

  if (error) {
    return (
      <>
        <PageHeader title="Eventos" />
        <EmptyState
          icon={CalendarDays}
          title="Erro ao carregar eventos"
          description="Verifique se o Firestore foi criado no projeto e se as regras foram publicadas."
        />
      </>
    )
  }

  return (
    <>
      <PageHeader
        title="Eventos"
        actions={
          <>
            <SearchInput
              value={search}
              onChange={setSearch}
              placeholder="Buscar pelo nome..."
              className="w-64"
            />
            <Button onClick={() => navigate('/eventos/novo')}>+ Novo evento</Button>
          </>
        }
      />

      {eventos.length === 0 ? (
        <EmptyState
          icon={CalendarDays}
          title="Nenhum evento ainda"
          description="Crie o primeiro evento para acompanhar gastos, ganhos e ticket médio."
          actionLabel="+ Novo evento"
          onAction={() => navigate('/eventos/novo')}
        />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={CalendarDays}
          title="Nenhum evento encontrado"
          description={`Nenhum evento corresponde à busca "${search}".`}
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6 w-full">
          {filtered.map((ev) => (
            <EventCard
              key={ev.id}
              evento={ev}
              onClick={() => navigate(`/eventos/${ev.id}`)}
              onDuplicate={() => void handleDuplicate(ev.id)}
              onDelete={() => setPendingDelete({ id: ev.id, titulo: ev.titulo })}
            />
          ))}
        </div>
      )}

      <ConfirmDialog
        open={pendingDelete !== null}
        onClose={() => setPendingDelete(null)}
        onConfirm={() => void handleDelete()}
        title="Excluir evento?"
        body={`O evento "${pendingDelete?.titulo ?? ''}" será excluído definitivamente. Esta ação não pode ser desfeita.`}
        loading={busyId === pendingDelete?.id}
      />
    </>
  )
}
