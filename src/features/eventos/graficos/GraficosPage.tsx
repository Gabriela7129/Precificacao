import { useEffect, useMemo, useState } from 'react'
import { BarChart3 } from 'lucide-react'
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { Card, EmptyState, FieldLabel, Input, PageHeader, Select, TableSkeleton } from '../../../components/ui'
import { formatBRL } from '../../../lib/format'
import { useEventos } from '../data'
import { resumoEvento } from '../calculations'
import { useCategorias } from '../categorias/data'
import {
  MESES_ABREV,
  dateInPeriod,
  periodOptions,
  type Granularidade,
} from './periodos'

type Metric = 'gasto' | 'ganho' | 'lucro' | 'ticket'

const METRIC_LABEL: Record<Metric, string> = {
  gasto: 'Gasto',
  ganho: 'Ganho',
  lucro: 'Lucro líquido',
  ticket: 'Ticket médio',
}

const GRAN_LABELS: { value: Granularidade; label: string }[] = [
  { value: 'todos', label: 'Todos' },
  { value: 'mes', label: 'Mês' },
  { value: 'bimestre', label: 'Bimestre' },
  { value: 'trimestre', label: 'Trimestre' },
  { value: 'quadrimestre', label: 'Quadrimestre' },
  { value: 'semestre', label: 'Semestre' },
  { value: 'ano', label: 'Ano' },
  { value: 'custom', label: 'Data personalizada' },
]

interface ChartPoint {
  label: string
  v1: number
  v2: number
  gasto: number
  ganho: number
  lucro: number
  ticket: number
}

const axisTick = (v: number) => `R$ ${Math.round(v).toLocaleString('pt-BR')}`

/** /graficos — Visualização 3. */
export function GraficosPage() {
  const { data: eventos, loading, error } = useEventos()
  const { data: categorias } = useCategorias()

  const [gran, setGran] = useState<Granularidade>('todos')
  const [block, setBlock] = useState<string | null>(null)
  const [customIni, setCustomIni] = useState('')
  const [customFim, setCustomFim] = useState('')
  const [cat, setCat] = useState('todas')
  const [groupBy, setGroupBy] = useState<'mes' | 'evento'>('mes')
  const [m1, setM1] = useState<Metric>('gasto')
  const [m2, setM2] = useState<Metric>('ganho')

  const dates = useMemo(() => eventos.map((e) => e.dataEvento).filter(Boolean), [eventos])

  const options = useMemo(() => periodOptions(dates, gran), [dates, gran])

  // Ao trocar a granularidade, seleciona o período mais recente com dados.
  useEffect(() => {
    setBlock(options[0]?.value ?? null)
  }, [options])

  const filtered = useMemo(
    () =>
      eventos.filter(
        (e) =>
          (cat === 'todas' || e.categoria === cat) &&
          dateInPeriod(e.dataEvento, { gran, block, customIni, customFim }),
      ),
    [eventos, cat, gran, block, customIni, customFim],
  )

  const totais = useMemo(() => {
    let gasto = 0
    let ganho = 0
    let vendas = 0
    for (const ev of filtered) {
      const r = resumoEvento(ev)
      gasto += r.totalGasto
      ganho += r.ganhos.totalGanho
      vendas += r.ganhos.totalVendas
    }
    return {
      gasto,
      ganho,
      lucro: ganho - gasto,
      ticket: vendas > 0 ? ganho / vendas : 0,
    }
  }, [filtered])

  const chartData: ChartPoint[] = useMemo(() => {
    const metric = (gasto: number, ganho: number, vendas: number) => ({
      gasto,
      ganho,
      lucro: ganho - gasto,
      ticket: vendas > 0 ? ganho / vendas : 0,
    })

    if (groupBy === 'evento') {
      return [...filtered]
        .sort((a, b) => a.dataEvento.localeCompare(b.dataEvento))
        .map((ev) => {
          const r = resumoEvento(ev)
          const m = metric(r.totalGasto, r.ganhos.totalGanho, r.ganhos.totalVendas)
          return { label: ev.titulo, v1: m[m1], v2: m[m2], ...m }
        })
    }

    const byMes = new Map<string, { gasto: number; ganho: number; vendas: number }>()
    for (const ev of filtered) {
      const key = (ev.dataEvento ?? '').slice(0, 7)
      if (!key) continue
      const acc = byMes.get(key) ?? { gasto: 0, ganho: 0, vendas: 0 }
      const r = resumoEvento(ev)
      acc.gasto += r.totalGasto
      acc.ganho += r.ganhos.totalGanho
      acc.vendas += r.ganhos.totalVendas
      byMes.set(key, acc)
    }
    return [...byMes.entries()]
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([key, acc]) => {
        const m = metric(acc.gasto, acc.ganho, acc.vendas)
        const monthNo = parseInt(key.slice(5), 10)
        return { label: `${MESES_ABREV[monthNo - 1]} ${key.slice(0, 4)}`, v1: m[m1], v2: m[m2], ...m }
      })
  }, [filtered, groupBy, m1, m2])

  // Eixo duplo quando as grandezas diferem muito (ex.: ganho × ticket médio).
  const dualAxis = useMemo(() => {
    const max1 = Math.max(...chartData.map((d) => Math.abs(d.v1)), 0)
    const max2 = Math.max(...chartData.map((d) => Math.abs(d.v2)), 0)
    if (max1 <= 0 || max2 <= 0) return false
    const ratio = Math.max(max1, max2) / Math.min(max1, max2)
    return ratio > 5
  }, [chartData])

  if (loading) {
    return (
      <>
        <PageHeader title="Gráficos" />
        <TableSkeleton />
      </>
    )
  }

  if (error) {
    return (
      <>
        <PageHeader title="Gráficos" />
        <EmptyState
          icon={BarChart3}
          title="Erro ao carregar eventos"
          description="Verifique se o Firestore foi criado no projeto e se as regras foram publicadas."
        />
      </>
    )
  }

  const catNames = [...new Set(categorias.map((c) => c.nome))].sort((a, b) =>
    a.localeCompare(b, 'pt-BR'),
  )

  return (
    <>
      <PageHeader title="Gráficos" />

      <Card className="mb-6 !p-4">
        <div className="flex flex-wrap items-end gap-4">
          <div>
            <FieldLabel htmlFor="gran">Período</FieldLabel>
            <Select id="gran" surface="white" value={gran} onChange={(e) => setGran(e.target.value as Granularidade)}>
              {GRAN_LABELS.map((g) => (
                <option key={g.value} value={g.value}>
                  {g.label}
                </option>
              ))}
            </Select>
          </div>

          {gran !== 'todos' && gran !== 'custom' && (
            <div>
              <FieldLabel htmlFor="block">Qual</FieldLabel>
              <Select id="block" surface="white" value={block ?? ''} onChange={(e) => setBlock(e.target.value)}>
                {options.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </Select>
            </div>
          )}

          {gran === 'custom' && (
            <>
              <div>
                <FieldLabel htmlFor="ini">De</FieldLabel>
                <Input id="ini" type="date" surface="white" value={customIni} onChange={(e) => setCustomIni(e.target.value)} />
              </div>
              <div>
                <FieldLabel htmlFor="fim">Até</FieldLabel>
                <Input id="fim" type="date" surface="white" value={customFim} onChange={(e) => setCustomFim(e.target.value)} />
              </div>
            </>
          )}

          <div>
            <FieldLabel htmlFor="cat">Categoria</FieldLabel>
            <Select id="cat" surface="white" value={cat} onChange={(e) => setCat(e.target.value)}>
              <option value="todas">Todos os eventos</option>
              {catNames.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </Select>
          </div>

          <div>
            <FieldLabel htmlFor="group">Agrupar por</FieldLabel>
            <Select
              id="group"
              surface="white"
              value={groupBy}
              onChange={(e) => setGroupBy(e.target.value as 'mes' | 'evento')}
            >
              <option value="mes">Por mês</option>
              <option value="evento">Por evento</option>
            </Select>
          </div>

          <div>
            <FieldLabel htmlFor="m1">Barra rosa</FieldLabel>
            <Select id="m1" surface="white" value={m1} onChange={(e) => setM1(e.target.value as Metric)}>
              {(Object.keys(METRIC_LABEL) as Metric[]).map((m) => (
                <option key={m} value={m}>
                  {METRIC_LABEL[m]}
                </option>
              ))}
            </Select>
          </div>

          <div>
            <FieldLabel htmlFor="m2">Barra âmbar</FieldLabel>
            <Select id="m2" surface="white" value={m2} onChange={(e) => setM2(e.target.value as Metric)}>
              {(Object.keys(METRIC_LABEL) as Metric[]).map((m) => (
                <option key={m} value={m}>
                  {METRIC_LABEL[m]}
                </option>
              ))}
            </Select>
          </div>
        </div>
      </Card>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
        <Card className="!p-5">
          <p className="text-xs text-gray-400 uppercase tracking-wide mb-1">Total gasto</p>
          <p className="text-xl font-bold text-gray-900">{formatBRL(totais.gasto)}</p>
        </Card>
        <Card className="!p-5">
          <p className="text-xs text-gray-400 uppercase tracking-wide mb-1">Total ganho</p>
          <p className="text-xl font-bold text-gray-900">{formatBRL(totais.ganho)}</p>
        </Card>
        <Card className="!p-5">
          <p className="text-xs text-gray-400 uppercase tracking-wide mb-1">Lucro líquido</p>
          <p className="text-xl font-bold text-rose-500">{formatBRL(totais.lucro)}</p>
        </Card>
        <Card className="!p-5">
          <p className="text-xs text-gray-400 uppercase tracking-wide mb-1">Ticket médio</p>
          <p className="text-xl font-bold text-gray-900">{formatBRL(totais.ticket)}</p>
        </Card>
      </div>

      <Card>
        {chartData.length === 0 ? (
          <p className="text-sm text-gray-400 text-center py-16">
            Nenhum evento no filtro selecionado.
          </p>
        ) : (
          <>
            <ResponsiveContainer width="100%" height={360}>
              <BarChart data={chartData} barGap={4} margin={{ top: 16, right: 8, left: 8, bottom: 8 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#fecdd3" vertical={false} />
                <XAxis
                  dataKey="label"
                  tick={{ fontSize: 12, fill: '#6b7280' }}
                  interval={0}
                  tickFormatter={(v: string) => (v.length > 16 ? `${v.slice(0, 15)}…` : v)}
                />
                <YAxis
                  yAxisId="left"
                  tick={{ fontSize: 12, fill: '#fb7185' }}
                  tickFormatter={axisTick}
                  width={80}
                />
                {dualAxis && (
                  <YAxis
                    yAxisId="right"
                    orientation="right"
                    tick={{ fontSize: 12, fill: '#d97706' }}
                    tickFormatter={axisTick}
                    width={80}
                  />
                )}
                <Tooltip
                  formatter={(value) => formatBRL(Number(value))}
                  contentStyle={{
                    backgroundColor: '#fff',
                    border: '1px solid #fecdd3',
                    borderRadius: 12,
                    fontSize: 13,
                  }}
                />
                <Legend wrapperStyle={{ fontSize: 13 }} />
                <Bar
                  yAxisId="left"
                  dataKey="v1"
                  name={METRIC_LABEL[m1]}
                  fill="#fb7185"
                  radius={[8, 8, 0, 0]}
                  maxBarSize={48}
                />
                <Bar
                  yAxisId={dualAxis ? 'right' : 'left'}
                  dataKey="v2"
                  name={METRIC_LABEL[m2]}
                  fill="#fbbf24"
                  radius={[8, 8, 0, 0]}
                  maxBarSize={48}
                />
              </BarChart>
            </ResponsiveContainer>
            {dualAxis && (
              <p className="text-xs text-gray-400 mt-2 text-center">
                Escalas diferentes: eixo esquerdo = {METRIC_LABEL[m1]} (rosa), eixo direito = {METRIC_LABEL[m2]} (âmbar).
              </p>
            )}
          </>
        )}
      </Card>
    </>
  )
}
