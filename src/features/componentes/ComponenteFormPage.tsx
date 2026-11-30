/**
 * `/componentes/novo` e `/componentes/:id` — página de composição em duas
 * colunas: composição à esquerda, painel de custo (ao vivo) à direita.
 *
 * Regras críticas:
 * - Ao salvar, persiste `unitCostSnapshot` de cada insumo (custo médio do
 *   momento), os custos calculados e `version` (1 na criação).
 * - Versões arquivadas (`isArchived`) são somente leitura: banner âmbar,
 *   campos desabilitados e sem card de ações.
 * - "Reavaliar custos" arquiva a versão atual e cria a próxima (version+1)
 *   com os custos recalculados — ver `data.ts`.
 */

import { useState } from 'react'
import { Controller, useFieldArray, useForm, type FieldErrors } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { useNavigate } from 'react-router-dom'
import { toast } from 'sonner'
import { Archive, ArrowLeft, Trash2 } from 'lucide-react'
import {
  Badge,
  Button,
  Card,
  ConfirmDialog,
  FieldError,
  FieldHint,
  FieldLabel,
  Input,
  SelectSearchable,
} from '../../components/ui'
import { formatBRL } from '../../lib/format'
import { componentHumanSplit, savedRateForProfile } from '../../lib/humanTime'
import {
  createComponent,
  updateComponent,
  useActiveWorkspaceId,
} from '../../services/firestore'
import type { SemiFinishedComponent, WithId } from '../../types'
import { calcularCustoComposicao, reavaliarComponente, useComposicaoData } from './data'

// ---------------------------------------------------------------------------
// Schema do formulário (tempos em minutos na UI)
// ---------------------------------------------------------------------------

const supplyLineSchema = z.object({
  supplyId: z.string().min(1, 'Selecione um insumo'),
  quantity: z.coerce
    .number({ invalid_type_error: 'Obrigatório' })
    .positive('Informe um valor maior que zero'),
  /** F1: snapshot preservado na edição; null = resolver com custo atual. */
  unitCostSnapshot: z.number().nullable().optional(),
})

const machineLineSchema = z.object({
  assetId: z.string().min(1, 'Selecione um ativo'),
  timeMinutes: z.coerce
    .number({ invalid_type_error: 'Obrigatório' })
    .min(0, 'Não pode ser negativo'),
  /** F1: snapshot preservado na edição; null = resolver com custo atual. */
  costPerHourSnapshot: z.number().nullable().optional(),
})

const lightToolLineSchema = z.object({
  toolId: z.string().min(1, 'Selecione um material leve'),
  /** F1: snapshot preservado na edição; null = resolver com custo atual. */
  costPerHourSnapshot: z.number().nullable().optional(),
})

const componentFormSchema = z.object({
  name: z.string().min(2, 'Informe um nome com pelo menos 2 caracteres'),
  isPackaging: z.boolean(),
  supplies: z.array(supplyLineSchema),
  machineAssets: z.array(machineLineSchema),
  lightTools: z.array(lightToolLineSchema),
  /** Tempo de mão de obra OPERACIONAL, em minutos (UI). */
  operationalTimeMinutes: z.coerce
    .number({ invalid_type_error: 'Obrigatório' })
    .min(0, 'Não pode ser negativo'),
  /** Tempo de mão de obra CRIATIVA, em minutos (UI). */
  creativeTimeMinutes: z.coerce
    .number({ invalid_type_error: 'Obrigatório' })
    .min(0, 'Não pode ser negativo'),
})

type ComponentFormValues = z.infer<typeof componentFormSchema>

type LineError = { message?: string } | undefined
interface RowErrors {
  supplyId?: LineError
  assetId?: LineError
  toolId?: LineError
  quantity?: LineError
  timeMinutes?: LineError
}

/**
 * Converte os erros de validação em mensagens legíveis para o aviso de
 * "não foi possível salvar" (toast + painel abaixo do botão Salvar) —
 * mesmo padrão do formulário de produtos.
 */
function mensagensDeErro(errs: FieldErrors<ComponentFormValues>): string[] {
  const msgs: string[] = []
  if (errs.name) msgs.push('Nome do componente é obrigatório.')

  const secao = (
    label: string,
    linhas: (RowErrors | undefined)[] | undefined,
    idKey: 'supplyId' | 'assetId' | 'toolId',
    extraKey: 'quantity' | 'timeMinutes',
  ) => {
    linhas?.forEach((e, i) => {
      if (!e) return
      if (e[idKey]?.message) msgs.push(`${label} — linha ${i + 1}: ${e[idKey]?.message}`)
      else if (e[extraKey]?.message)
        msgs.push(`${label} — linha ${i + 1} (quantidade): ${e[extraKey]?.message}`)
    })
  }

  secao('Insumos', errs.supplies as (RowErrors | undefined)[], 'supplyId', 'quantity')
  secao('Ativo pesado', errs.machineAssets as (RowErrors | undefined)[], 'assetId', 'timeMinutes')
  secao('Materiais leves', errs.lightTools as (RowErrors | undefined)[], 'toolId', 'quantity')
  return msgs
}

// ---------------------------------------------------------------------------
// Página de composição (criação quando `componente` é ausente)
// ---------------------------------------------------------------------------

export interface ComponenteFormPageProps {
  componente?: WithId<SemiFinishedComponent>
  /** Criação a partir da aba "Embalagem": checkbox já marcado. */
  isPackagingInicial?: boolean
}

export function ComponenteFormPage({ componente, isPackagingInicial = false }: ComponenteFormPageProps) {
  const isEdit = componente != null
  const readOnly = componente?.isArchived ?? false

  const navigate = useNavigate()
  const wsId = useActiveWorkspaceId()
  const { supplies, heavyAssets, lightTools, settings } = useComposicaoData()

  const [confirmReavaliar, setConfirmReavaliar] = useState(false)
  const [reavaliando, setReavaliando] = useState(false)
  const [confirmArquivar, setConfirmArquivar] = useState(false)
  const [arquivando, setArquivando] = useState(false)
  /** Mensagens de validação exibidas após tentativa de salvar com campos faltando. */
  const [saveErrors, setSaveErrors] = useState<string[]>([])

  const handleArquivar = async () => {
    if (!wsId || !componente) return
    setArquivando(true)
    try {
      await updateComponent(wsId, componente.id, { isArchived: true })
      toast.success('Componente arquivado')
      setConfirmArquivar(false)
      navigate('/componentes')
    } catch {
      toast.error('Não foi possível arquivar. Tente novamente.')
    } finally {
      setArquivando(false)
    }
  }

  const {
    register,
    control,
    handleSubmit,
    watch,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<ComponentFormValues>({
    resolver: zodResolver(componentFormSchema),
    mode: 'onBlur',
    defaultValues: componente
      ? {
          name: componente.name,
          isPackaging: componente.isPackaging ?? false,
          supplies: (componente.supplies ?? []).map((l) => ({
            supplyId: l.supplyId,
            quantity: l.quantity,
            unitCostSnapshot: l.unitCostSnapshot ?? null,
          })),
          machineAssets: (componente.machineAssets ?? []).map((l) => ({
            assetId: l.assetId,
            timeMinutes: l.timeMinutes,
            costPerHourSnapshot: l.costPerHourSnapshot ?? null,
          })),
          lightTools: (componente.lightTools ?? []).map((l) => ({
            toolId: l.toolId,
            costPerHourSnapshot: l.costPerHourSnapshot ?? null,
          })),
          operationalTimeMinutes: Math.round(componentHumanSplit(componente).operationalHours * 60),
          creativeTimeMinutes: Math.round(componentHumanSplit(componente).creativeHours * 60),
        }
      : {
          name: '',
          isPackaging: isPackagingInicial,
          supplies: [],
          machineAssets: [],
          lightTools: [],
          operationalTimeMinutes: 0,
          creativeTimeMinutes: 0,
        },
  })

  const { fields: supplyFields, append: appendSupply, remove: removeSupply } = useFieldArray({ control, name: 'supplies' })
  const { fields: machineFields, append: appendMachine, remove: removeMachine } = useFieldArray({ control, name: 'machineAssets' })
  const { fields: lightToolFields, append: appendLightTool, remove: removeLightTool } = useFieldArray({ control, name: 'lightTools' })
  const values = watch()

  // F1: na edição, os valores-hora salvos por perfil são preservados;
  // documento legado tem um único valor-hora, do perfil gravado. Sem
  // snapshot (criação/perfil novo) resolve para as settings atuais.
  const savedOperationalRate = isEdit
    ? savedRateForProfile('operational', componente.operationalHourlyRate, componente.humanProfile, componente.humanHourlyRate)
    : null
  const savedCreativeRate = isEdit
    ? savedRateForProfile('creative', componente.creativeHourlyRate, componente.humanProfile, componente.humanHourlyRate)
    : null

  // Recálculo ao vivo do painel de custo. F1: snapshots salvos são preservados
  // (edição); linhas novas/entidades trocadas usam os custos atuais.
  const custo = calcularCustoComposicao(
    {
      supplies: (values.supplies ?? []).map((l) => ({
        supplyId: l?.supplyId ?? '',
        quantity: Number(l?.quantity) || 0,
        unitCostSnapshot: l?.unitCostSnapshot ?? null,
      })),
      machineAssets: (values.machineAssets ?? []).map((l) => ({
        assetId: l?.assetId ?? '',
        timeMinutes: Number(l?.timeMinutes) || 0,
        costPerHourSnapshot: l?.costPerHourSnapshot ?? null,
      })),
      lightTools: (values.lightTools ?? []).map((l) => ({
        toolId: l?.toolId ?? '',
        costPerHourSnapshot: l?.costPerHourSnapshot ?? null,
      })),
      operationalTimeMinutes: Number(values.operationalTimeMinutes) || 0,
      creativeTimeMinutes: Number(values.creativeTimeMinutes) || 0,
      operationalHourlyRate: savedOperationalRate,
      creativeHourlyRate: savedCreativeRate,
    },
    supplies,
    heavyAssets,
    lightTools,
    settings,
  )

  const onSubmit = handleSubmit(
    async (formValues) => {
    if (!wsId) return
    setSaveErrors([])
    try {
      const payload = {
        name: formValues.name.trim(),
        isPackaging: formValues.isPackaging,
        supplies: custo.lines,
        machineAssets: custo.machineLines,
        lightTools: custo.lightToolLines,
        humanTimeHours: custo.humanTimeHours,
        humanProfile: custo.humanProfile,
        humanHourlyRate: custo.humanHourlyRate,
        operationalTimeHours: custo.operationalTimeHours,
        creativeTimeHours: custo.creativeTimeHours,
        operationalHourlyRate: custo.operationalHourlyRate,
        creativeHourlyRate: custo.creativeHourlyRate,
        unitCost: custo.unitCost,
      }
      if (componente) {
        await updateComponent(wsId, componente.id, payload)
      } else {
        await createComponent(wsId, { ...payload, version: 1, isArchived: false, isPackaging: formValues.isPackaging })
      }
      toast.success('Componente salvo com sucesso')
      navigate('/componentes')
    } catch {
      toast.error('Não foi possível salvar. Tente novamente.')
    }
  },
  /** Submit com validação reprovada: avisa o que está faltando (toast + painel). */
  (errs) => {
    const msgs = mensagensDeErro(errs as FieldErrors<ComponentFormValues>)
    setSaveErrors(msgs.length > 0 ? msgs : ['Verifique os campos destacados em vermelho.'])
    toast.error(msgs[0] ?? 'Não foi possível salvar: faltam informações no formulário.', {
      description: msgs.length > 1 ? `+ ${msgs.length - 1} outro(s) campo(s) com problema.` : undefined,
      duration: 6000,
    })
  },
  )

  const handleReavaliar = async () => {
    if (!wsId || !componente) return
    setReavaliando(true)
    try {
      const novoId = await reavaliarComponente(wsId, componente, supplies, heavyAssets, lightTools, settings)
      toast.success(`Nova versão criada (v${componente.version + 1})`)
      setConfirmReavaliar(false)
      navigate(`/componentes/${novoId}`)
    } catch {
      toast.error('Não foi possível salvar. Tente novamente.')
    } finally {
      setReavaliando(false)
    }
  }

  return (
    <div>
      {/* Cabeçalho com voltar */}
      <div className="flex items-center gap-3 mb-6">
        <button
          type="button"
          onClick={() => navigate('/componentes')}
          className="p-2 hover:bg-rose-100 rounded-lg text-gray-600 transition"
          aria-label="Voltar para componentes"
        >
          <ArrowLeft className="w-5 h-5" />
        </button>
        <h1 className="text-2xl font-bold text-gray-900">
          {isEdit ? componente.name : isPackagingInicial ? 'Nova embalagem' : 'Novo componente'}
        </h1>
        {isEdit && <Badge variant="rose">v{componente.version}</Badge>}
      </div>

      {readOnly && (
        <div className="bg-amber-100 border border-amber-300 text-amber-900 rounded-2xl p-4 text-sm flex gap-2 items-center mb-6">
          <Archive className="w-4 h-4 flex-shrink-0" />
          <span>
            Versão arquivada (v{componente?.version}) — somente leitura. Reavalie para gerar uma
            nova versão.
          </span>
        </div>
      )}

      <form onSubmit={onSubmit}>
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Coluna principal — composição */}
          <fieldset disabled={readOnly} className="lg:col-span-2 space-y-6 border-0 p-0 m-0 min-w-0">
            <Card>
              <h2 className="font-semibold text-gray-900 mb-4">Dados básicos</h2>
              <div className="space-y-4">
                <div>
                  <FieldLabel htmlFor="name">Nome do componente</FieldLabel>
                  <Input
                    id="name"
                    placeholder="Ex.: Miolo A5 Costurado"
                    error={!!errors.name}
                    {...register('name')}
                  />
                  {errors.name && <FieldError>{errors.name.message}</FieldError>}
                </div>
                <label className="flex items-center gap-3 cursor-pointer">
                  <input
                    type="checkbox"
                    className="w-5 h-5 rounded border-rose-200 text-rose-500 focus:ring-rose-400"
                    {...register('isPackaging')}
                  />
                  <span className="text-sm text-gray-700">Este componente é uma embalagem</span>
                </label>
              </div>
            </Card>

            <Card>
              <h2 className="font-semibold text-gray-900 mb-4">Insumos</h2>
              <div className="space-y-3">
                {supplyFields.map((field, index) => {
                  const line = values.supplies?.[index]
                  const supply = supplies.find((s) => s.id === line?.supplyId)
                  // F1: subtotal usa o snapshot preservado (edição) ou o custo atual (linha nova).
                  const effectiveUnitCost = line?.unitCostSnapshot ?? supply?.averageCost
                  const subtotal = supply != null && effectiveUnitCost != null
                    ? (Number(line?.quantity) || 0) * effectiveUnitCost
                    : 0
                  return (
                    <div key={field.id}>
                      <div className="flex gap-3 items-start">
                        <div className="flex-[3] min-w-0">
                          <Controller
                            control={control}
                            name={`supplies.${index}.supplyId`}
                            render={({ field: { onChange, value } }) => (
                              <SelectSearchable
                                options={supplies
                                  .filter((s) => !values.supplies?.some((existing, i) => existing.supplyId === s.id && i !== index))
                                  .map((s) => ({
                                    value: s.id,
                                    label: `${s.name} (${formatBRL(s.averageCost)}/${s.unit})`,
                                  }))}
                                value={value}
                                onChange={(next) => {
                                  // F1: trocar o insumo descarta o snapshot (custo atual será resolvido).
                                  if (next !== value) setValue(`supplies.${index}.unitCostSnapshot`, null)
                                  onChange(next)
                                }}
                                placeholder="Selecione um insumo"
                                error={!!errors.supplies?.[index]?.supplyId}
                              />
                            )}
                          />
                        </div>
                        <div className="w-24 flex-shrink-0">
                          <FieldLabel htmlFor={`supply-qty-${index}`} className="sr-only">
                            Qtd.
                          </FieldLabel>
                          <Input
                            id={`supply-qty-${index}`}
                            type="number"
                            min="0"
                            step="any"
                            placeholder="Qtd."
                            error={!!errors.supplies?.[index]?.quantity}
                            {...register(`supplies.${index}.quantity`)}
                          />
                        </div>
                        <span className="text-sm text-gray-600 w-20 text-right pt-2">
                          {formatBRL(subtotal)}
                        </span>
                        <button
                          type="button"
                          onClick={() => removeSupply(index)}
                          className="p-2 text-gray-400 hover:text-red-600 hover:bg-rose-50 rounded-lg transition mt-0.5"
                          aria-label="Remover insumo"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                      {(errors.supplies?.[index]?.supplyId || errors.supplies?.[index]?.quantity) && (
                        <FieldError>
                          {errors.supplies[index]?.supplyId?.message ??
                            errors.supplies[index]?.quantity?.message}
                        </FieldError>
                      )}
                    </div>
                  )
                })}
                {supplyFields.length === 0 && (
                  <p className="text-sm text-gray-500">Nenhum insumo adicionado.</p>
                )}
              </div>
              <div className="mt-4">
                <Button
                  variant="ghost"
                  type="button"
                  onClick={() => appendSupply({ supplyId: '', quantity: 1 })}
                >
                  + Adicionar insumo
                </Button>
              </div>
            </Card>

            <Card>
              <h2 className="font-semibold text-gray-900 mb-4">Ativo pesado</h2>
              <div className="space-y-3">
                {machineFields.map((field, index) => {
                  const line = values.machineAssets?.[index]
                  const asset = heavyAssets.find((a) => a.id === line?.assetId)
                  // F1: subtotal usa o snapshot preservado (edição) ou o custo atual (linha nova).
                  const effectiveCostPerHour = line?.costPerHourSnapshot ?? asset?.totalCostPerHour
                  const subtotal = asset != null && effectiveCostPerHour != null
                    ? ((Number(line?.timeMinutes) || 0) / 60) * effectiveCostPerHour
                    : 0
                  return (
                    <div key={field.id}>
                      <div className="flex gap-3 items-start">
                        <div className="flex-[3] min-w-0">
                          <Controller
                            control={control}
                            name={`machineAssets.${index}.assetId`}
                            render={({ field: { onChange, value } }) => (
                              <SelectSearchable
                                options={heavyAssets
                                  .filter((a) => !values.machineAssets?.some((existing, i) => existing.assetId === a.id && i !== index))
                                  .map((a) => ({
                                    value: a.id,
                                    label: `${a.name} (${formatBRL(a.totalCostPerHour)}/h)`,
                                  }))}
                                value={value}
                                onChange={(next) => {
                                  // F1: trocar o ativo descarta o snapshot (custo atual será resolvido).
                                  if (next !== value) setValue(`machineAssets.${index}.costPerHourSnapshot`, null)
                                  onChange(next)
                                }}
                                placeholder="Selecione um ativo"
                                error={!!errors.machineAssets?.[index]?.assetId}
                              />
                            )}
                          />
                        </div>
                        <div className="w-24 flex-shrink-0">
                          <FieldLabel htmlFor={`machine-min-${index}`} className="sr-only">
                            Min.
                          </FieldLabel>
                          <Input
                            id={`machine-min-${index}`}
                            type="number"
                            min="0"
                            step="1"
                            placeholder="Min."
                            error={!!errors.machineAssets?.[index]?.timeMinutes}
                            {...register(`machineAssets.${index}.timeMinutes`)}
                          />
                        </div>
                        <span className="text-sm text-gray-600 w-20 text-right pt-2">
                          {formatBRL(subtotal)}
                        </span>
                        <button
                          type="button"
                          onClick={() => removeMachine(index)}
                          className="p-2 text-gray-400 hover:text-red-600 hover:bg-rose-50 rounded-lg transition mt-0.5"
                          aria-label="Remover ativo"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                      {(errors.machineAssets?.[index]?.assetId || errors.machineAssets?.[index]?.timeMinutes) && (
                        <FieldError>
                          {errors.machineAssets[index]?.assetId?.message ??
                            errors.machineAssets[index]?.timeMinutes?.message}
                        </FieldError>
                      )}
                    </div>
                  )
                })}
                {machineFields.length === 0 && (
                  <p className="text-sm text-gray-500">Nenhum ativo adicionado.</p>
                )}
              </div>
              <div className="mt-4">
                <Button
                  variant="ghost"
                  type="button"
                  onClick={() => appendMachine({ assetId: '', timeMinutes: 0 })}
                >
                  + Adicionar ativo
                </Button>
              </div>
            </Card>

            <Card>
              <h2 className="font-semibold text-gray-900 mb-4">Materiais leves</h2>
              <p className="text-xs text-gray-500 mb-3">
                Cada material entra com custo fixo = manutenção mensal (valor pago × taxa %).
              </p>
              <div className="space-y-3">
                {lightToolFields.map((field, index) => {
                  const line = values.lightTools?.[index]
                  const tool = lightTools.find((t) => t.id === line?.toolId)
                  // F1: subtotal usa o snapshot preservado (edição) ou o custo atual (linha nova).
                  const subtotal = line?.costPerHourSnapshot ?? tool?.monthlyMaintenanceCost ?? 0
                  return (
                    <div key={field.id}>
                      <div className="flex gap-3 items-start">
                        <div className="flex-[3] min-w-0">
                          <Controller
                            control={control}
                            name={`lightTools.${index}.toolId`}
                            render={({ field: { onChange, value } }) => (
                              <SelectSearchable
                                options={lightTools
                                  .filter((t) => !values.lightTools?.some((existing, i) => existing.toolId === t.id && i !== index))
                                  .map((t) => ({
                                    value: t.id,
                                    label: `${t.name} (${formatBRL(t.monthlyMaintenanceCost)})`,
                                  }))}
                                value={value}
                                onChange={(next) => {
                                  // F1: trocar o material descarta o snapshot (custo atual será resolvido).
                                  if (next !== value) setValue(`lightTools.${index}.costPerHourSnapshot`, null)
                                  onChange(next)
                                }}
                                placeholder="Selecione um material leve"
                                error={!!errors.lightTools?.[index]?.toolId}
                              />
                            )}
                          />
                        </div>
                        <span className="text-sm text-gray-600 w-20 text-right pt-2">
                          {formatBRL(subtotal)}
                        </span>
                        <button
                          type="button"
                          onClick={() => removeLightTool(index)}
                          className="p-2 text-gray-400 hover:text-red-600 hover:bg-rose-50 rounded-lg transition mt-0.5"
                          aria-label="Remover material leve"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                      {errors.lightTools?.[index]?.toolId && (
                        <FieldError>
                          {errors.lightTools[index]?.toolId?.message}
                        </FieldError>
                      )}
                    </div>
                  )
                })}
                {lightToolFields.length === 0 && (
                  <p className="text-sm text-gray-500">Nenhum material leve adicionado.</p>
                )}
              </div>
              <div className="mt-4">
                <Button
                  variant="ghost"
                  type="button"
                  onClick={() => appendLightTool({ toolId: '' })}
                >
                  + Adicionar material leve
                </Button>
              </div>
            </Card>

            <Card>
              <h2 className="font-semibold text-gray-900 mb-4">Mão de obra</h2>
              <div className="space-y-4">
                <div>
                  <FieldLabel htmlFor="operationalTimeMinutes">Tempo operacional (minutos)</FieldLabel>
                  <Input
                    id="operationalTimeMinutes"
                    type="number"
                    min="0"
                    step="1"
                    error={!!errors.operationalTimeMinutes}
                    {...register('operationalTimeMinutes')}
                  />
                  <FieldHint>Valor hora operacional: {formatBRL(custo.operationalHourlyRate)}</FieldHint>
                  {errors.operationalTimeMinutes && (
                    <FieldError>{errors.operationalTimeMinutes.message}</FieldError>
                  )}
                </div>
                <div>
                  <FieldLabel htmlFor="creativeTimeMinutes">Tempo criativo (minutos)</FieldLabel>
                  <Input
                    id="creativeTimeMinutes"
                    type="number"
                    min="0"
                    step="1"
                    error={!!errors.creativeTimeMinutes}
                    {...register('creativeTimeMinutes')}
                  />
                  <FieldHint>Valor hora criativo: {formatBRL(custo.creativeHourlyRate)}</FieldHint>
                  {errors.creativeTimeMinutes && (
                    <FieldError>{errors.creativeTimeMinutes.message}</FieldError>
                  )}
                </div>
              </div>
            </Card>
          </fieldset>

          {/* Coluna lateral — painel de custo ao vivo + ações */}
          <div className="space-y-6">
            <Card className="lg:sticky lg:top-8">
              <h2 className="font-semibold text-gray-900 mb-4">Resumo</h2>
              <div className="space-y-2 text-sm">
                <div className="flex justify-between">
                  <span className="text-gray-600">Insumos</span>
                  <span className="font-medium text-gray-800">{formatBRL(custo.suppliesCost)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-600">Máquina</span>
                  <span className="font-medium text-gray-800">{formatBRL(custo.machineCost)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-600">Materiais leves</span>
                  <span className="font-medium text-gray-800">{formatBRL(custo.lightToolCost)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-600">Mão de obra</span>
                  <span className="font-medium text-gray-800">{formatBRL(custo.humanCost)}</span>
                </div>
                <div className="border-t border-rose-100 pt-2 mt-2 flex justify-between items-end">
                  <span className="text-gray-600">Custo unitário</span>
                  <span className="text-2xl font-bold text-rose-500">
                    {formatBRL(custo.unitCost)}
                  </span>
                </div>
              </div>
            </Card>

            {!readOnly && (
              <Card className="space-y-2">
                <Button type="submit" className="w-full" loading={isSubmitting}>
                  {isEdit ? 'Salvar alterações' : 'Salvar componente'}
                </Button>
                {isEdit && (
                  <Button
                    type="button"
                    variant="secondary"
                    className="w-full"
                    onClick={() => setConfirmReavaliar(true)}
                  >
                    Reavaliar custos
                  </Button>
                )}
                {isEdit && (
                  <Button
                    type="button"
                    variant="secondary"
                    className="w-full"
                    onClick={() => setConfirmArquivar(true)}
                  >
                    Arquivar versão
                  </Button>
                )}
                <Button
                  type="button"
                  variant="secondary"
                  className="w-full"
                  onClick={() => navigate('/componentes')}
                >
                  Cancelar
                </Button>
                {saveErrors.length > 0 && (
                  <div className="rounded-xl border border-red-200 bg-red-50 p-3">
                    <p className="text-sm font-medium text-red-700 mb-1">
                      Não foi possível salvar — verifique o que falta:
                    </p>
                    <ul className="list-disc list-inside space-y-0.5">
                      {saveErrors.map((msg, i) => (
                        <li key={i} className="text-xs text-red-600">{msg}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </Card>
            )}
          </div>
        </div>
      </form>

      {isEdit && (
        <ConfirmDialog
          open={confirmReavaliar}
          onClose={() => setConfirmReavaliar(false)}
          onConfirm={() => void handleReavaliar()}
          title="Reavaliar custos?"
          body={`A versão atual (v${componente.version}) será arquivada e uma nova versão (v${componente.version + 1}) será criada com os custos de hoje.`}
          confirmLabel="Reavaliar"
          variant="primary"
          loading={reavaliando}
        />
      )}

      {isEdit && (
        <ConfirmDialog
          open={confirmArquivar}
          onClose={() => setConfirmArquivar(false)}
          onConfirm={() => void handleArquivar()}
          title="Arquivar este componente?"
          body={`A versão atual (v${componente.version}) ficará somente leitura e aparecerá na página de Componentes Arquivados.`}
          confirmLabel="Arquivar"
          variant="danger"
          loading={arquivando}
        />
      )}
    </div>
  )
}
