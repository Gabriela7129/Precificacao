import { useEffect, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { Controller, useFieldArray, useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { ArrowLeft, CalendarDays, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import {
  Button,
  Card,
  ConfirmDialog,
  CurrencyInput,
  EmptyState,
  FieldError,
  FieldLabel,
  Input,
  Modal,
  Select,
  Skeleton,
} from '../../components/ui'
import { formatBRL } from '../../lib/format'
import {
  LABEL_GANHO,
  LABEL_TRANSPORTE,
  TIPOS_GANHO,
  TIPOS_TRANSPORTE,
  resumoEvento,
  totalLinhaAlimentacao,
  totalLinhaTransporte,
} from './calculations'
import { createEvento, newLineId, updateEvento, useEvento } from './data'
import { eventoFormSchema, type EventoFormValues } from './schema'
import { createCategoria, sortCategorias, useCategorias } from './categorias/data'
import type { Evento, TipoTransporte, WithId } from './types'

const num = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : 0)

interface SingleGanhos {
  dinheiro: { valor: number | null; qtd: number | null }
  pix: { valor: number | null; qtd: number | null }
  cartao: { valor: number | null; qtd: number | null }
}

const emptySingles = (): SingleGanhos => ({
  dinheiro: { valor: null, qtd: null },
  pix: { valor: null, qtd: null },
  cartao: { valor: null, qtd: null },
})

function emptyDefaults(): EventoFormValues {
  return {
    categoria: '',
    titulo: '',
    dataEvento: '',
    dataFim: null,
    local: '',
    valorEvento: null,
    transporte: [],
    alimentacao: [],
    demaisGastos: [],
    ganhos: [],
  }
}

function eventoToDefaults(ev: Evento): EventoFormValues {
  return {
    categoria: ev.categoria ?? '',
    titulo: ev.titulo ?? '',
    dataEvento: ev.dataEvento ?? '',
    dataFim: ev.dataFim ?? null,
    local: ev.local ?? '',
    valorEvento: ev.valorEvento ?? null,
    transporte: (ev.transporte ?? []).map((l) => ({
      id: l.id || newLineId('tr'),
      tipo: l.tipo,
      valor: l.valor ?? null!,
      quantidade: l.tipo === 'uber' ? null : (l.quantidade ?? 1),
    })),
    alimentacao: (ev.alimentacao ?? []).map((l) => ({
      id: l.id || newLineId('al'),
      descricao: l.descricao ?? '',
      valor: l.valor ?? 0,
      quantidadeComprada: l.quantidadeComprada ?? null!,
      utilizado: l.utilizado ?? 0,
    })),
    demaisGastos: (ev.demaisGastos ?? []).map((l) => ({
      id: l.id || newLineId('dg'),
      descricao: l.descricao ?? '',
      valor: l.valor ?? null!,
    })),
    ganhos: (ev.ganhos ?? []).map((l) => ({
      id: l.id || newLineId('gn'),
      tipo: l.tipo,
      obs: l.obs ?? '',
      valor: l.valor ?? 0,
      quantidade: l.quantidade ?? 0,
    })),
  }
}

/** Agrega lançamentos de ganho nos 3 campos fixos (modo 1 dia). */
function aggregateSingles(ganhos: Evento['ganhos']): SingleGanhos {
  const s = emptySingles()
  for (const l of ganhos ?? []) {
    const forma = s[l.tipo]
    if (!forma) continue
    forma.valor = (forma.valor ?? 0) + (l.valor ?? 0)
    forma.qtd = (forma.qtd ?? 0) + (l.quantidade ?? 0)
  }
  return s
}

export interface EventoFormPageProps {
  mode: 'create' | 'edit'
  evento?: WithId<Evento> | null
}

/** Formulário de evento (novo/editar) com resumo lateral sticky. */
export function EventoFormPage({ mode, evento = null }: EventoFormPageProps) {
  const navigate = useNavigate()
  const { data: categorias } = useCategorias()
  const [saving, setSaving] = useState(false)
  const [confirmDiscard, setConfirmDiscard] = useState(false)
  const [catModalOpen, setCatModalOpen] = useState(false)
  const [newCatName, setNewCatName] = useState('')
  const [creatingCat, setCreatingCat] = useState(false)

  const {
    register,
    control,
    handleSubmit,
    setValue,
    getValues,
    watch,
    formState: { errors, isDirty },
  } = useForm<EventoFormValues>({
    resolver: zodResolver(eventoFormSchema),
    defaultValues: evento ? eventoToDefaults(evento) : emptyDefaults(),
  })

  const transporte = useFieldArray({ control, name: 'transporte' })
  const alimentacao = useFieldArray({ control, name: 'alimentacao' })
  const demaisGastos = useFieldArray({ control, name: 'demaisGastos' })
  const ganhos = useFieldArray({ control, name: 'ganhos' })

  // Ganhos modo 1 dia: 3 campos fixos fora do RHF.
  const [singles, setSingles] = useState<SingleGanhos>(() =>
    evento ? aggregateSingles(evento.ganhos) : emptySingles(),
  )
  const [singlesDirty, setSinglesDirty] = useState(false)

  const watched = watch()
  const multiDia = Boolean(watched.dataFim && watched.dataFim !== watched.dataEvento)

  // Troca de modo 1 dia ↔ vários dias: converte campos fixos ↔ lançamentos.
  const prevMulti = useRef<boolean | null>(null)
  useEffect(() => {
    if (prevMulti.current === null) {
      prevMulti.current = multiDia
      return
    }
    if (prevMulti.current === multiDia) return
    prevMulti.current = multiDia
    if (multiDia) {
      const rows = TIPOS_GANHO.flatMap((t) => {
        const s = singles[t]
        if ((s.valor ?? 0) <= 0 && (s.qtd ?? 0) <= 0) return []
        return [{ id: newLineId('gn'), tipo: t, obs: '', valor: s.valor ?? 0, quantidade: s.qtd ?? 0 }]
      })
      setValue('ganhos', rows, { shouldDirty: true })
    } else {
      setSingles(aggregateSingles(getValues('ganhos')))
      setSinglesDirty(true)
      setValue('ganhos', [], { shouldDirty: true })
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [multiDia])

  // ── Resumo lateral (tempo real) ──
  const singlesRows = TIPOS_GANHO.flatMap((t) => {
    const s = singles[t]
    if ((s.valor ?? 0) <= 0 && (s.qtd ?? 0) <= 0) return []
    return [{ id: t, tipo: t, obs: '', valor: s.valor ?? 0, quantidade: s.qtd ?? 0 }]
  })
  const draft: Evento = {
    categoria: '',
    titulo: '',
    dataEvento: '',
    valorEvento: num(watched.valorEvento),
    transporte: (watched.transporte ?? []).map((l) => ({
      id: l.id ?? '',
      tipo: l.tipo,
      valor: num(l.valor),
      quantidade: l.tipo === 'uber' ? undefined : num(l.quantidade) || 1,
    })),
    alimentacao: (watched.alimentacao ?? []).map((l) => ({
      id: l.id ?? '',
      descricao: l.descricao ?? '',
      valor: num(l.valor),
      quantidadeComprada: num(l.quantidadeComprada),
      utilizado: num(l.utilizado),
    })),
    demaisGastos: (watched.demaisGastos ?? []).map((l) => ({
      id: l.id ?? '',
      descricao: l.descricao ?? '',
      valor: num(l.valor),
    })),
    ganhos: multiDia
      ? (watched.ganhos ?? []).map((l) => ({
          id: l.id ?? '',
          tipo: l.tipo,
          obs: l.obs,
          valor: num(l.valor),
          quantidade: num(l.quantidade),
        }))
      : singlesRows,
  }
  const r = resumoEvento(draft)

  const goBack = () => {
    if (isDirty || singlesDirty) setConfirmDiscard(true)
    else navigate(mode === 'edit' && evento ? `/eventos/${evento.id}` : '/eventos')
  }

  const onSubmit = async (values: EventoFormValues) => {
    const multi = Boolean(values.dataFim && values.dataFim !== values.dataEvento)
    const ganhosFinal = multi
      ? (values.ganhos ?? [])
          .filter((g) => num(g.valor) > 0 || num(g.quantidade) > 0)
          .map((g) => ({
            id: newLineId('gn'),
            tipo: g.tipo,
            obs: g.obs?.trim() ? g.obs.trim() : undefined,
            valor: num(g.valor),
            quantidade: num(g.quantidade),
          }))
      : singlesRows.map((g) => ({
          id: newLineId('gn'),
          tipo: g.tipo,
          obs: undefined,
          valor: num(g.valor),
          quantidade: num(g.quantidade),
        }))

    const payload: Evento = {
      categoria: values.categoria.trim(),
      titulo: values.titulo.trim(),
      dataEvento: values.dataEvento,
      dataFim: multi ? values.dataFim : null,
      local: values.local?.trim() ? values.local.trim() : null,
      valorEvento: num(values.valorEvento),
      transporte: (values.transporte ?? [])
        .filter((l) => num(l.valor) > 0)
        .map((l) => ({
          id: newLineId('tr'),
          tipo: l.tipo,
          valor: num(l.valor),
          quantidade: l.tipo === 'uber' ? undefined : num(l.quantidade) || 1,
        })),
      alimentacao: (values.alimentacao ?? [])
        .filter((l) => l.descricao.trim() && num(l.quantidadeComprada) > 0)
        .map((l) => ({
          id: newLineId('al'),
          descricao: l.descricao.trim(),
          valor: num(l.valor),
          quantidadeComprada: num(l.quantidadeComprada),
          utilizado: num(l.utilizado),
        })),
      demaisGastos: (values.demaisGastos ?? [])
        .filter((l) => l.descricao.trim() && num(l.valor) > 0)
        .map((l) => ({
          id: newLineId('dg'),
          descricao: l.descricao.trim(),
          valor: num(l.valor),
        })),
      ganhos: ganhosFinal,
    }

    setSaving(true)
    try {
      if (mode === 'create') {
        const id = await createEvento(payload)
        toast.success('Evento criado.')
        navigate(`/eventos/${id}`)
      } else if (evento) {
        await updateEvento(evento.id, payload)
        toast.success('Evento salvo.')
        navigate(`/eventos/${evento.id}`)
      }
    } catch (err) {
      // eslint-disable-next-line no-console
      console.error('[evento] salvar:', err)
      toast.error('Não foi possível salvar o evento.')
    } finally {
      setSaving(false)
    }
  }

  const onInvalid = () => {
    toast.error('Corrija os campos destacados antes de salvar.')
  }

  const handleCreateCategoria = async () => {
    const nome = newCatName.trim()
    if (!nome) return
    setCreatingCat(true)
    try {
      const saved = await createCategoria(nome, categorias)
      if (saved) {
        setValue('categoria', saved, { shouldDirty: true, shouldValidate: true })
        toast.success(`Categoria "${saved}" criada.`)
      }
      setCatModalOpen(false)
      setNewCatName('')
    } catch (err) {
      // eslint-disable-next-line no-console
      console.error('[categorias] criar:', err)
      toast.error('Não foi possível criar a categoria.')
    } finally {
      setCreatingCat(false)
    }
  }

  const addTransporte = (tipo: TipoTransporte) => {
    transporte.append({
      id: newLineId('tr'),
      tipo,
      valor: null as unknown as number,
      quantidade: tipo === 'uber' ? null : 1,
    })
  }

  const transporteRows = watched.transporte ?? []
  const sortedCats = sortCategorias(categorias)

  const moneyValue = (v: unknown): number | null =>
    typeof v === 'number' && Number.isFinite(v) ? v : null

  return (
    <form onSubmit={handleSubmit(onSubmit, onInvalid)} noValidate>
      <div className="flex items-center gap-3 mb-6">
        <button
          type="button"
          onClick={goBack}
          className="p-2 hover:bg-rose-100 rounded-lg text-gray-600"
          aria-label="Voltar"
        >
          <ArrowLeft className="w-5 h-5" />
        </button>
        <h1 className="text-2xl font-bold text-gray-900">
          {mode === 'create' ? 'Novo evento' : 'Editar evento'}
        </h1>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 space-y-6">
          {/* Informações */}
          <Card>
            <h3 className="font-semibold text-gray-900 mb-4">Informações</h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="md:col-span-2">
                <FieldLabel htmlFor="categoria">Categoria *</FieldLabel>
                <div className="flex gap-2">
                  <Select id="categoria" className="flex-1" error={Boolean(errors.categoria)} {...register('categoria')}>
                    <option value="">Selecione...</option>
                    {sortedCats.map((c) => (
                      <option key={c.id} value={c.nome}>
                        {c.nome}
                      </option>
                    ))}
                  </Select>
                  <Button type="button" variant="secondary" className="whitespace-nowrap" onClick={() => setCatModalOpen(true)}>
                    + Nova categoria
                  </Button>
                </div>
                {errors.categoria && <FieldError>{errors.categoria.message}</FieldError>}
                {sortedCats.length === 0 && (
                  <p className="text-xs text-gray-500 mt-1">
                    Nenhuma categoria ainda — crie a primeira em "+ Nova categoria".
                  </p>
                )}
              </div>
              <div className="md:col-span-2">
                <FieldLabel htmlFor="titulo">Título *</FieldLabel>
                <Input id="titulo" placeholder="Ex.: Feira de Artesanato" error={Boolean(errors.titulo)} {...register('titulo')} />
                {errors.titulo && <FieldError>{errors.titulo.message}</FieldError>}
              </div>
              <div>
                <FieldLabel htmlFor="dataEvento">Data do evento *</FieldLabel>
                <Input id="dataEvento" type="date" error={Boolean(errors.dataEvento)} {...register('dataEvento')} />
                {errors.dataEvento && <FieldError>{errors.dataEvento.message}</FieldError>}
              </div>
              <div>
                <FieldLabel htmlFor="dataFim">
                  Data de término <span className="text-gray-400 font-normal">(opcional — vários dias)</span>
                </FieldLabel>
                <Input id="dataFim" type="date" error={Boolean(errors.dataFim)} {...register('dataFim')} />
                {errors.dataFim && <FieldError>{errors.dataFim.message}</FieldError>}
              </div>
              <div>
                <FieldLabel htmlFor="local">Local</FieldLabel>
                <Input id="local" placeholder="Cidade - UF" {...register('local')} />
              </div>
              <div>
                <FieldLabel>Valor do evento (R$)</FieldLabel>
                <Controller
                  control={control}
                  name="valorEvento"
                  render={({ field }) => (
                    <CurrencyInput
                      value={moneyValue(field.value)}
                      onChange={field.onChange}
                      placeholder="0,00"
                    />
                  )}
                />
              </div>
            </div>
          </Card>

          {/* Transporte */}
          <Card>
            <div className="flex flex-wrap justify-between items-center gap-2 mb-4">
              <h3 className="font-semibold text-gray-900">Transporte</h3>
              <div className="flex gap-2">
                {TIPOS_TRANSPORTE.map((t) => (
                  <Button key={t} type="button" variant="secondary" className="px-3 py-1.5 text-xs" onClick={() => addTransporte(t)}>
                    + {LABEL_TRANSPORTE[t]}
                  </Button>
                ))}
              </div>
            </div>
            {transporte.fields.length === 0 ? (
              <p className="text-sm text-gray-400 px-1">Nenhum lançamento.</p>
            ) : (
              <div className="space-y-3">
                {transporte.fields.map((f, i) => {
                  const row = transporteRows[i]
                  const tipo = (row?.tipo ?? f.tipo) as TipoTransporte
                  const total = row ? totalLinhaTransporte({ ...row, tipo, quantidade: row.quantidade ?? undefined }) : 0
                  return (
                    <div key={f.id} className="flex flex-wrap items-end gap-3 p-3 bg-rose-50 rounded-xl">
                      <div className="w-24 text-sm font-medium pb-2">{LABEL_TRANSPORTE[tipo]}</div>
                      <div className="w-32">
                        <label className="block text-[11px] text-gray-400 mb-1">VALOR (R$)</label>
                        <Controller
                          control={control}
                          name={`transporte.${i}.valor`}
                          render={({ field }) => (
                            <CurrencyInput value={moneyValue(field.value)} onChange={field.onChange} surface="white" />
                          )}
                        />
                      </div>
                      {tipo !== 'uber' && (
                        <div className="w-20">
                          <label className="block text-[11px] text-gray-400 mb-1">QTD</label>
                          <Input
                            type="number"
                            min={1}
                            surface="white"
                            className="px-3"
                            {...register(`transporte.${i}.quantidade`, { valueAsNumber: true })}
                          />
                        </div>
                      )}
                      <div className="ml-auto text-right pb-1">
                        <span className="block text-[11px] text-gray-400 mb-1">TOTAL</span>
                        <span className="font-medium text-sm">{formatBRL(total)}</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => transporte.remove(i)}
                        className="p-1.5 rounded-lg text-gray-500 hover:bg-rose-100 hover:text-red-600 transition"
                        aria-label="Remover"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  )
                })}
              </div>
            )}
          </Card>

          {/* Alimentação */}
          <Card>
            <div className="flex justify-between items-center gap-2 mb-4">
              <div>
                <h3 className="font-semibold text-gray-900">Alimentação</h3>
                <p className="text-xs text-gray-500">Total = (valor ÷ qtd comprada) × utilizado</p>
              </div>
              <Button
                type="button"
                variant="secondary"
                className="px-3 py-1.5 text-xs"
                onClick={() =>
                  alimentacao.append({
                    id: newLineId('al'),
                    descricao: '',
                    valor: 0,
                    quantidadeComprada: null as unknown as number,
                    utilizado: 0,
                  })
                }
              >
                + Adicionar
              </Button>
            </div>
            {alimentacao.fields.length === 0 ? (
              <p className="text-sm text-gray-400 px-1">Nenhum lançamento.</p>
            ) : (
              <div className="space-y-3">
                {alimentacao.fields.map((f, i) => {
                  const row = (watched.alimentacao ?? [])[i]
                  const total = row
                    ? totalLinhaAlimentacao({
                        ...row,
                        valor: num(row.valor),
                        quantidadeComprada: num(row.quantidadeComprada),
                        utilizado: num(row.utilizado),
                      })
                    : 0
                  return (
                    <div key={f.id} className="grid grid-cols-2 md:grid-cols-12 gap-2 items-end p-3 bg-amber-50 rounded-xl">
                      <div className="col-span-2 md:col-span-3">
                        <label className="block text-[11px] text-gray-400 mb-1">DESCRIÇÃO</label>
                        <Input surface="white" className="px-3" placeholder="Ex.: Pão" error={Boolean(errors.alimentacao?.[i]?.descricao)} {...register(`alimentacao.${i}.descricao`)} />
                      </div>
                      <div className="md:col-span-2">
                        <label className="block text-[11px] text-gray-400 mb-1">VALOR (R$)</label>
                        <Controller
                          control={control}
                          name={`alimentacao.${i}.valor`}
                          render={({ field }) => (
                            <CurrencyInput value={moneyValue(field.value)} onChange={field.onChange} surface="white" />
                          )}
                        />
                      </div>
                      <div className="md:col-span-2">
                        <label className="block text-[11px] text-gray-400 mb-1">QTD COMPRADA</label>
                        <Input type="number" min={1} surface="white" className="px-3" error={Boolean(errors.alimentacao?.[i]?.quantidadeComprada)} {...register(`alimentacao.${i}.quantidadeComprada`, { valueAsNumber: true })} />
                      </div>
                      <div className="md:col-span-2">
                        <label className="block text-[11px] text-gray-400 mb-1">UTILIZADO</label>
                        <Input type="number" min={0} surface="white" className="px-3" {...register(`alimentacao.${i}.utilizado`, { valueAsNumber: true })} />
                      </div>
                      <div className="md:col-span-2 text-right pb-2">
                        <span className="block text-[11px] text-gray-400 mb-1">TOTAL</span>
                        <span className="font-medium text-sm">{formatBRL(total)}</span>
                      </div>
                      <div className="md:col-span-1 flex justify-center">
                        <button
                          type="button"
                          onClick={() => alimentacao.remove(i)}
                          className="p-1.5 rounded-lg text-gray-500 hover:bg-rose-100 hover:text-red-600 transition"
                          aria-label="Remover"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  )
                })}
              </div>
            )}
          </Card>

          {/* Demais gastos */}
          <Card>
            <div className="flex justify-between items-center gap-2 mb-4">
              <div>
                <h3 className="font-semibold text-gray-900">Demais gastos</h3>
                <p className="text-xs text-gray-500">Tudo que não entra em nenhuma categoria</p>
              </div>
              <Button
                type="button"
                variant="secondary"
                className="px-3 py-1.5 text-xs"
                onClick={() => demaisGastos.append({ id: newLineId('dg'), descricao: '', valor: null as unknown as number })}
              >
                + Adicionar
              </Button>
            </div>
            {demaisGastos.fields.length === 0 ? (
              <p className="text-sm text-gray-400 px-1">Nenhum lançamento.</p>
            ) : (
              <div className="space-y-3">
                {demaisGastos.fields.map((f, i) => (
                  <div key={f.id} className="flex items-end gap-3 p-3 bg-rose-50 rounded-xl">
                    <div className="flex-1">
                      <label className="block text-[11px] text-gray-400 mb-1">DESCRIÇÃO</label>
                      <Input surface="white" className="px-3" error={Boolean(errors.demaisGastos?.[i]?.descricao)} {...register(`demaisGastos.${i}.descricao`)} />
                    </div>
                    <div className="w-32">
                      <label className="block text-[11px] text-gray-400 mb-1">VALOR (R$)</label>
                      <Controller
                        control={control}
                        name={`demaisGastos.${i}.valor`}
                        render={({ field }) => (
                          <CurrencyInput value={moneyValue(field.value)} onChange={field.onChange} surface="white" />
                        )}
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => demaisGastos.remove(i)}
                      className="p-1.5 rounded-lg text-gray-500 hover:bg-rose-100 hover:text-red-600 transition"
                      aria-label="Remover"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </Card>

          {/* Ganhos */}
          <Card>
            <div className="flex flex-wrap justify-between items-center gap-2 mb-4">
              <div>
                <h3 className="font-semibold text-gray-900">Ganhos</h3>
                <p className="text-xs text-gray-500">
                  {multiDia
                    ? 'Vários dias: um lançamento por dia/forma — o resumo soma por forma'
                    : 'Preencha os totais do evento em cada forma'}
                </p>
              </div>
              {multiDia && (
                <div className="flex gap-2">
                  {TIPOS_GANHO.map((t) => (
                    <Button
                      key={t}
                      type="button"
                      variant="secondary"
                      className="px-3 py-1.5 text-xs"
                      onClick={() => ganhos.append({ id: newLineId('gn'), tipo: t, obs: '', valor: 0, quantidade: 0 })}
                    >
                      + {LABEL_GANHO[t]}
                    </Button>
                  ))}
                </div>
              )}
            </div>

            {!multiDia ? (
              <div className="space-y-3">
                {TIPOS_GANHO.map((t) => (
                  <div key={t} className="grid grid-cols-12 gap-2 items-center p-3 bg-amber-50 rounded-xl">
                    <span className="col-span-4 text-sm font-medium">{LABEL_GANHO[t]}</span>
                    <div className="col-span-4">
                      <CurrencyInput
                        value={singles[t].valor}
                        onChange={(v) => {
                          setSingles((s) => ({ ...s, [t]: { ...s[t], valor: v } }))
                          setSinglesDirty(true)
                        }}
                        surface="white"
                        placeholder="0,00"
                      />
                    </div>
                    <div className="col-span-4">
                      <Input
                        type="number"
                        min={0}
                        surface="white"
                        className="px-3"
                        placeholder="Nº de vendas"
                        value={singles[t].qtd ?? ''}
                        onChange={(e) => {
                          const v = e.target.value === '' ? null : Number(e.target.value)
                          setSingles((s) => ({ ...s, [t]: { ...s[t], qtd: v } }))
                          setSinglesDirty(true)
                        }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            ) : ganhos.fields.length === 0 ? (
              <p className="text-sm text-gray-400 px-1">
                Nenhum lançamento — use os botões acima para adicionar (ex.: um por dia).
              </p>
            ) : (
              <div className="space-y-3">
                {ganhos.fields.map((f, i) => (
                  <div key={f.id} className="grid grid-cols-12 gap-2 items-center p-3 bg-amber-50 rounded-xl">
                    <span className="col-span-2 text-sm font-medium">
                      {LABEL_GANHO[(watched.ganhos ?? [])[i]?.tipo ?? f.tipo]}
                    </span>
                    <div className="col-span-4">
                      <Input surface="white" className="px-3" placeholder="Descrição (ex.: sábado)" {...register(`ganhos.${i}.obs`)} />
                    </div>
                    <div className="col-span-2">
                      <Controller
                        control={control}
                        name={`ganhos.${i}.valor`}
                        render={({ field }) => (
                          <CurrencyInput value={moneyValue(field.value)} onChange={field.onChange} surface="white" />
                        )}
                      />
                    </div>
                    <div className="col-span-3">
                      <Input type="number" min={0} surface="white" className="px-3" placeholder="Vendas" {...register(`ganhos.${i}.quantidade`, { valueAsNumber: true })} />
                    </div>
                    <div className="col-span-1 flex justify-center">
                      <button
                        type="button"
                        onClick={() => ganhos.remove(i)}
                        className="p-1.5 rounded-lg text-gray-500 hover:bg-rose-100 hover:text-red-600 transition"
                        aria-label="Remover"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>

        {/* Painel lateral: Resumo */}
        <div className="lg:col-span-1">
          <div className="lg:sticky lg:top-0 space-y-4">
            <Card>
              <h3 className="font-semibold text-gray-900 mb-4">Resumo</h3>

              <p className="text-[11px] uppercase tracking-wide text-gray-400 mb-2">Gastos</p>
              <div className="space-y-1.5 text-sm">
                <div className="flex justify-between">
                  <span className="text-gray-600">Valor do evento</span>
                  <span className="font-medium">{formatBRL(r.valorEvento)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-600">Transporte</span>
                  <span className="font-medium">{formatBRL(r.transporte.total)}</span>
                </div>
                {TIPOS_TRANSPORTE.filter((t) => r.transporte.contagens[t] > 0).map((t) => {
                  const count = r.transporte.contagens[t]
                  const raw = transporteRows.filter((l) => l.tipo === t)
                  let label = LABEL_TRANSPORTE[t]
                  if (count > 1) label += ` (${count} lançamentos)`
                  else if (t !== 'uber' && raw[0] && num(raw[0].quantidade) > 1) {
                    label += ` (${num(raw[0].quantidade)} × ${formatBRL(num(raw[0].valor))})`
                  }
                  return (
                    <div key={t} className="pl-4 flex justify-between text-xs text-gray-500">
                      <span>{label}</span>
                      <span>{formatBRL(r.transporte.porTipo[t])}</span>
                    </div>
                  )
                })}
                <div className="flex justify-between">
                  <span className="text-gray-600">Alimentação</span>
                  <span className="font-medium">{formatBRL(r.totalAlimentacao)}</span>
                </div>
                {r.alimentacaoItens.map((item, idx) => (
                  <div key={idx} className="pl-4 flex justify-between text-xs text-gray-500">
                    <span className="truncate mr-2">{item.descricao}</span>
                    <span>{formatBRL(item.total)}</span>
                  </div>
                ))}
                <div className="flex justify-between">
                  <span className="text-gray-600">Demais gastos</span>
                  <span className="font-medium">{formatBRL(r.totalDemais)}</span>
                </div>
                <div className="flex justify-between border-t border-rose-100 pt-2 mt-2 text-base font-bold">
                  <span>Total gasto</span>
                  <span className="text-gray-900">{formatBRL(r.totalGasto)}</span>
                </div>
              </div>

              <p className="text-[11px] uppercase tracking-wide text-gray-400 mt-5 mb-2">
                Ganhos <span className="normal-case">(somados por forma)</span>
              </p>
              <div className="space-y-1.5 text-sm">
                {TIPOS_GANHO.map((t) => {
                  const f = r.ganhos.porForma[t]
                  const label = f.lancamentos > 1 ? `${LABEL_GANHO[t]} (${f.lancamentos} lançamentos)` : LABEL_GANHO[t]
                  return (
                    <div key={t} className="flex justify-between">
                      <span className="text-gray-600">{label}</span>
                      <span className="font-medium">{formatBRL(f.valor)}</span>
                    </div>
                  )
                })}
                <div className="flex justify-between">
                  <span className="text-gray-600">Qtd total vendida</span>
                  <span className="font-medium">{r.ganhos.totalVendas}</span>
                </div>
                <div className="flex justify-between border-t border-rose-100 pt-2 mt-2 text-base font-bold">
                  <span>Valor total</span>
                  <span className="text-gray-900">{formatBRL(r.ganhos.totalGanho)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-600">Ticket médio</span>
                  <span className="font-medium">{formatBRL(r.ganhos.ticketMedio)}</span>
                </div>
                <div className="flex justify-between border-t border-rose-100 pt-2 mt-2 text-base font-bold">
                  <span>Lucro líquido</span>
                  <span className="text-rose-500">{formatBRL(r.lucroLiquido)}</span>
                </div>
              </div>
            </Card>

            <div className="flex gap-3">
              <Button type="submit" className="flex-1 py-3" loading={saving}>
                Salvar
              </Button>
              <Button type="button" variant="secondary" className="flex-1 py-3" onClick={goBack}>
                Descartar
              </Button>
            </div>
          </div>
        </div>
      </div>

      {/* Modal: nova categoria */}
      <Modal
        open={catModalOpen}
        onClose={() => setCatModalOpen(false)}
        title="Nova categoria"
        footer={
          <div className="flex gap-3 justify-end">
            <Button type="button" variant="secondary" onClick={() => setCatModalOpen(false)}>
              Cancelar
            </Button>
            <Button type="button" onClick={() => void handleCreateCategoria()} loading={creatingCat}>
              Criar categoria
            </Button>
          </div>
        }
      >
        <FieldLabel htmlFor="nova-categoria">Nome da categoria</FieldLabel>
        <Input
          id="nova-categoria"
          value={newCatName}
          onChange={(e) => setNewCatName(e.target.value)}
          placeholder="Ex.: Feira, Anime, Exposição..."
          autoFocus
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault()
              void handleCreateCategoria()
            }
          }}
        />
      </Modal>

      {/* Confirmação de descarte */}
      <ConfirmDialog
        open={confirmDiscard}
        onClose={() => setConfirmDiscard(false)}
        onConfirm={() => navigate(mode === 'edit' && evento ? `/eventos/${evento.id}` : '/eventos')}
        title="Descartar alterações?"
        body="As alterações não salvas serão perdidas."
        confirmLabel="Descartar"
        variant="danger"
      />
    </form>
  )
}

/** /eventos/novo */
export function EventoNovoPage() {
  return <EventoFormPage mode="create" />
}

/** /eventos/:id/editar */
export function EventoEditarPage() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const { data: evento, loading, error } = useEvento(id)

  if (loading) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-10 w-64" />
        <Skeleton className="h-96 w-full" />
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

  return <EventoFormPage key={evento.id} mode="edit" evento={evento} />
}
