import { useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Download, Table as TableIcon, Upload } from 'lucide-react'
import { toast } from 'sonner'
import {
  Badge,
  Button,
  EmptyState,
  FieldLabel,
  Modal,
  PageHeader,
  SearchInput,
  Select,
  Table,
  TBody,
  TD,
  TH,
  THead,
  TR,
  TableSkeleton,
} from '../../../components/ui'
import { formatBRL, formatDateRange } from '../../../lib/format'
import { matchesSearch } from '../../../lib/search'
import { resumoEvento } from '../calculations'
import { createEvento, sortEventosByDateDesc } from '../data'
import { sortCategorias, useCategorias } from '../categorias/data'
import { exportEventos } from './exportacao'
import { parseImportFile, type ImportParseResult } from './importacao'
import type { WithId, Evento } from '../types'

/** /tabela — Visualização 2: tabela unificada com busca, export e import. */
export function TabelaPage() {
  const navigate = useNavigate()
  const { data: eventos, loading, error } = useEventosLocal()
  const { data: categorias } = useCategorias()
  const [search, setSearch] = useState('')
  const fileRef = useRef<HTMLInputElement>(null)
  const [parsing, setParsing] = useState(false)
  const [importResult, setImportResult] = useState<ImportParseResult | null>(null)
  const [importCat, setImportCat] = useState('')
  const [importing, setImporting] = useState(false)

  const sorted = useMemo(() => sortEventosByDateDesc(eventos), [eventos])

  const filtered = useMemo(
    () =>
      sorted.filter((ev) =>
        matchesSearch(
          [ev.titulo, ev.local ?? '', formatDateRange(ev.dataEvento, ev.dataFim)].join(' '),
          search,
        ),
      ),
    [sorted, search],
  )

  const handleImportFile = async (file: File) => {
    setParsing(true)
    try {
      const result = await parseImportFile(file, sorted)
      if (result.drafts.length === 0 && result.issues.length === 0) {
        toast.error('Nenhuma linha aproveitável encontrada na planilha.')
        return
      }
      setImportResult(result)
      setImportCat('')
    } catch (err) {
      // eslint-disable-next-line no-console
      console.error('[tabela] import:', err)
      toast.error(err instanceof Error ? err.message : 'Não foi possível ler o arquivo.')
    } finally {
      setParsing(false)
    }
  }

  const handleConfirmImport = async () => {
    if (!importResult || importing) return
    const newDrafts = importResult.drafts.filter((d) => d.status === 'new')
    if (newDrafts.length === 0) return
    if (importResult.format === 'legado' && !importCat.trim()) {
      toast.error('Escolha a categoria para os eventos importados.')
      return
    }
    setImporting(true)
    let ok = 0
    let fail = 0
    const catsToAdd = new Set<string>()
    try {
      for (const d of newDrafts) {
        const cat = (d.evento.categoria || importCat).trim()
        if (cat) catsToAdd.add(cat)
        try {
          await createEvento({ ...d.evento, categoria: cat })
          ok += 1
        } catch {
          fail += 1
        }
      }
      // Garante categorias novas na coleção (best-effort).
      for (const cat of catsToAdd) {
        try {
          const exists = categorias.some(
            (c) => c.nome.normalize('NFD').toLowerCase() === cat.normalize('NFD').toLowerCase(),
          )
          if (!exists) await createEventoCategoria(cat)
        } catch {
          /* ignore */
        }
      }
      toast.success(
        `${ok} evento(s) importado(s)${fail ? `, ${fail} com erro` : ''}${
          importResult.drafts.some((d) => d.status === 'duplicate') ? ' · duplicados ignorados' : ''
        }.`,
      )
      setImportResult(null)
    } finally {
      setImporting(false)
    }
  }

  if (loading) {
    return (
      <>
        <PageHeader title="Tabela de eventos" />
        <TableSkeleton />
      </>
    )
  }

  if (error) {
    return (
      <>
        <PageHeader title="Tabela de eventos" />
        <EmptyState
          icon={TableIcon}
          title="Erro ao carregar eventos"
          description="Verifique se o Firestore foi criado no projeto e se as regras foram publicadas."
        />
      </>
    )
  }

  return (
    <>
      <PageHeader
        title="Tabela de eventos"
        actions={
          <>
            <SearchInput
              value={search}
              onChange={setSearch}
              placeholder="Buscar por nome, data ou local..."
              className="w-72"
            />
            <input
              ref={fileRef}
              type="file"
              accept=".xlsx,.xls"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0]
                if (f) void handleImportFile(f)
                if (fileRef.current) fileRef.current.value = ''
              }}
            />
            <Button variant="secondary" onClick={() => fileRef.current?.click()} disabled={parsing} loading={parsing}>
              {!parsing && <Upload className="w-4 h-4" />}
              Importar (.xlsx)
            </Button>
            <Button variant="secondary" onClick={() => exportEventos(sorted)} disabled={sorted.length === 0}>
              <Download className="w-4 h-4" />
              Baixar (.xlsx)
            </Button>
          </>
        }
      />

      {sorted.length === 0 ? (
        <EmptyState
          icon={TableIcon}
          title="Nenhum evento ainda"
          description="Crie eventos na aba Eventos ou importe sua planilha existente com o botão Importar."
          actionLabel="Ir para Eventos"
          onAction={() => navigate('/eventos')}
        />
      ) : (
        <Table>
          <THead>
            <tr>
              <TH>Nome do evento</TH>
              <TH className="text-right">Total gasto</TH>
              <TH className="text-right">Total ganho</TH>
              <TH className="text-right">Ticket médio</TH>
              <TH className="text-right">Lucro líquido</TH>
            </tr>
          </THead>
          <TBody>
            {filtered.map((ev: WithId<Evento>) => {
              const r = resumoEvento(ev)
              return (
                <TR
                  key={ev.id}
                  className="cursor-pointer"
                  onClick={() => navigate(`/eventos/${ev.id}`)}
                >
                  <TD>
                    <p className="font-medium text-gray-900">{ev.titulo}</p>
                    <p className="text-xs text-gray-400">
                      {[ev.categoria, formatDateRange(ev.dataEvento, ev.dataFim), ev.local]
                        .filter(Boolean)
                        .join(' · ')}
                    </p>
                  </TD>
                  <TD className="text-right font-medium text-gray-900">{formatBRL(r.totalGasto)}</TD>
                  <TD className="text-right font-medium text-gray-900">{formatBRL(r.ganhos.totalGanho)}</TD>
                  <TD className="text-right text-gray-900">{formatBRL(r.ganhos.ticketMedio)}</TD>
                  <TD className="text-right font-bold text-rose-500">{formatBRL(r.lucroLiquido)}</TD>
                </TR>
              )
            })}
          </TBody>
        </Table>
      )}

      <p className="text-xs text-gray-400 mt-3">
        Clique em uma linha para abrir o card detalhado do evento. O download inclui: nome, categoria,
        data, data fim, local, valor do evento, totais de transporte/alimentação/demais gastos, total
        gasto, ganhos por forma (valor e vendas), total ganho, ticket médio e lucro líquido.
      </p>

      {/* Modal de pré-validação da importação */}
      <Modal
        open={importResult !== null}
        onClose={() => (importing ? undefined : setImportResult(null))}
        title="Importar eventos"
        wide
        footer={
          <div className="flex gap-3 justify-end">
            <Button variant="secondary" onClick={() => setImportResult(null)} disabled={importing}>
              Cancelar
            </Button>
            <Button
              onClick={() => void handleConfirmImport()}
              loading={importing}
              disabled={!importResult || importResult.drafts.filter((d) => d.status === 'new').length === 0}
            >
              Importar {importResult?.drafts.filter((d) => d.status === 'new').length ?? 0} evento(s)
            </Button>
          </div>
        }
      >
        {importResult && (
          <div className="space-y-4">
            <p className="text-sm text-gray-600">
              Formato detectado:{' '}
              <strong>
                {importResult.format === 'template' ? 'arquivo do app (template)' : 'planilha legada "Ticket Médio"'}
              </strong>
              {importResult.ignored > 0 && ` · ${importResult.ignored} linha(s) TOTAL/vazias ignoradas`}
            </p>

            {importResult.format === 'legado' && (
              <div>
                <FieldLabel htmlFor="import-cat">Categoria aplicada aos eventos importados *</FieldLabel>
                <Select
                  id="import-cat"
                  value={importCat}
                  onChange={(e) => setImportCat(e.target.value)}
                >
                  <option value="">Selecione...</option>
                  {sortCategorias(categorias).map((c) => (
                    <option key={c.id} value={c.nome}>
                      {c.nome}
                    </option>
                  ))}
                </Select>
                <p className="text-xs text-gray-500 mt-1">
                  A planilha antiga não tem categoria. Se precisar de outra, crie antes em Novo evento → "+ Nova categoria".
                </p>
              </div>
            )}

            <div className="max-h-64 overflow-y-auto space-y-2">
              {importResult.drafts.map((d, i) => {
                const r = resumoEvento(d.evento)
                return (
                  <div
                    key={i}
                    className={`flex justify-between items-center gap-3 p-3 rounded-xl text-sm ${
                      d.status === 'duplicate' ? 'bg-gray-50 opacity-60' : 'bg-amber-50'
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="font-medium text-gray-900 truncate">{d.label}</p>
                      <p className="text-xs text-gray-500">
                        gasto {formatBRL(r.totalGasto)} · ganho {formatBRL(r.ganhos.totalGanho)} ·{' '}
                        {r.ganhos.totalVendas} vendas
                        {d.evento.dataFim ? ' · vários dias' : ''}
                      </p>
                    </div>
                    <Badge variant={d.status === 'duplicate' ? 'muted' : 'rose'}>
                      {d.status === 'duplicate' ? 'Duplicado — será pulado' : 'Novo'}
                    </Badge>
                  </div>
                )
              })}
            </div>

            {importResult.issues.length > 0 && (
              <div className="bg-rose-50 border border-rose-200 rounded-xl p-3">
                <p className="text-xs font-semibold text-rose-700 mb-1">Problemas encontrados:</p>
                <ul className="text-xs text-gray-600 space-y-1">
                  {importResult.issues.map((iss, i) => (
                    <li key={i}>
                      Linha {iss.row}: {iss.message}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}
      </Modal>
    </>
  )
}

// ── helpers locais ──
import { useCollection } from '../firestore'
import { createDoc } from '../firestore'
import type { Categoria } from '../types'

function useEventosLocal() {
  return useCollection<Evento>('eventos')
}

async function createEventoCategoria(nome: string): Promise<void> {
  await createDoc<Categoria>('categorias', { nome })
}
