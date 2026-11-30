import { Archive, ArrowLeft } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { toast } from 'sonner'
import { Badge } from '../../components/ui/Badge'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { ConfirmDialog } from '../../components/ui/ConfirmDialog'
import { FieldLabel, Select } from '../../components/ui/Input'
import { PercentInput } from '../../components/ui/PercentInput'
import { Skeleton } from '../../components/ui/Skeleton'
import { productDirectCost } from '../../lib/calculations'
import { blendedHourlyRate, dominantHumanProfile, productFinalHumanSplit } from '../../lib/humanTime'
import { hasFeeTiers } from '../../lib/marketplaceTiers'
import { formatBRL, formatDate, formatMinutes, formatPercent } from '../../lib/format'
import {
  createProduct,
  updateProduct,
  useActiveWorkspaceId,
  useLightTools,
  useMarketplaces,
  useSemiFinishedComponents,
  useSupplies,
  useHeavyAssets,
} from '../../services/firestore'
import type { ProductComponentLine, ProductLightToolLine, ProductMachineLine, ProductPackagingLine, ProductSupplyLine } from '../../types'
import { analisarLevesCompartilhados, hourlyRateForProfile, useProduct, useProductVersions, useSettingsDoc } from './data'
import { calcularQuebraDeCusto } from './costBreakdown'
import { computePricing } from './pricing'
import { PricingBreakdown } from './components/PricingBreakdown'

const asTimestamp = (value: unknown) => value as { toDate: () => Date } | undefined

/** /produtos/:id — detalhe em duas colunas com auto-save de margem/marketplace (design.md 5.12). */
export function ProdutoDetalhePage() {
  const navigate = useNavigate()
  const { id } = useParams<{ id: string }>()
  const wsId = useActiveWorkspaceId()!

  const { product, loading } = useProduct(id)
  const { settings } = useSettingsDoc()
  const { data: components } = useSemiFinishedComponents()
  const { data: marketplaces } = useMarketplaces()
  const { data: lightTools } = useLightTools()
  const { data: supplies } = useSupplies()
  const { data: heavyAssets } = useHeavyAssets()
  const versions = useProductVersions(product)

  const [margin, setMargin] = useState<number | null>(null)
  const [marketplaceId, setMarketplaceId] = useState('')
  const [reassessOpen, setReassessOpen] = useState(false)
  const [archiveOpen, setArchiveOpen] = useState(false)
  const [acting, setActing] = useState(false)

  // Inicializa os campos de precificação a partir do produto carregado.
  useEffect(() => {
    if (product) {
      setMargin(product.profitMargin)
      setMarketplaceId(product.marketplaceId ?? '')
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [product?.id])

  const componentsById = useMemo(() => new Map(components.map((c) => [c.id, c])), [components])
  const lightToolsById = useMemo(() => new Map(lightTools.map((t) => [t.id, t])), [lightTools])
  const suppliesById = useMemo(() => new Map(supplies.map((s) => [s.id, s])), [supplies])
  const heavyAssetsById = useMemo(() => new Map(heavyAssets.map((a) => [a.id, a])), [heavyAssets])

  /** Materiais leves compartilhados entre os componentes/embalagens do produto. */
  const sharedLightTools = useMemo(() => {
    if (!product) return { infos: [], deduction: 0 }
    return analisarLevesCompartilhados(
      product.components,
      product.packaging,
      componentsById,
      lightToolsById,
      product.lightTools ?? [],
    )
  }, [product, componentsById, lightToolsById])

  const marketplace = useMemo(
    () => marketplaces.find((m) => m.id === marketplaceId) ?? null,
    [marketplaces, marketplaceId],
  )

  const pricing = useMemo(() => {
    if (!product) return null
    return computePricing({
      directCost: product.directCost,
      profitMargin: margin ?? 0,
      marketplace,
      desiredNetValue: product.desiredNetValue,
    })
  }, [product, margin, marketplace])

  // Auto-save com debounce de 800 ms para margem e marketplace.
  const skipFirstSave = useRef(true)
  useEffect(() => {
    if (!product || product.isArchived || !pricing) return
    if (skipFirstSave.current) {
      skipFirstSave.current = false
      return
    }
    const persisted = { margin: product.profitMargin, marketplaceId: product.marketplaceId ?? '' }
    if ((margin ?? 0) === persisted.margin && marketplaceId === persisted.marketplaceId) return

    const timer = setTimeout(() => {
      void (async () => {
        try {
          await updateProduct(wsId, product.id, {
            profitMargin: margin ?? 0,
            marketplaceId: marketplaceId || null,
            salePrice: pricing.salePrice,
          })
          toast.success('Precificação atualizada')
        } catch {
          toast.error('Não foi possível salvar. Tente novamente.')
        }
      })()
    }, 800)
    return () => clearTimeout(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [margin, marketplaceId])

  const handleReassess = async () => {
    if (!product) return
    setActing(true)
    try {
      // Nova versão com os custos de HOJE (snapshots atualizados).
      const newSupplyLines: ProductSupplyLine[] = (product.supplies ?? []).map((l) => ({
        supplyId: l.supplyId,
        quantity: l.quantity,
        unitCostSnapshot: suppliesById.get(l.supplyId)?.averageCost ?? l.unitCostSnapshot,
      }))
      const newComponentLines: ProductComponentLine[] = product.components.map((l) => ({
        componentId: l.componentId,
        quantity: l.quantity,
        unitCostSnapshot: componentsById.get(l.componentId)?.unitCost ?? l.unitCostSnapshot,
      }))
      const newPackagingLines: ProductPackagingLine[] = product.packaging.map((l) => ({
        componentId: l.componentId,
        quantity: l.quantity,
        unitCostSnapshot: componentsById.get(l.componentId ?? '')?.unitCost ?? l.unitCostSnapshot,
      }))
      const newMachineLines: ProductMachineLine[] = (product.machineAssets ?? []).map((l) => ({
        assetId: l.assetId,
        timeMinutes: l.timeMinutes,
        costPerHourSnapshot: heavyAssetsById.get(l.assetId)?.totalCostPerHour ?? l.costPerHourSnapshot,
      }))
      const newDirectLightToolLines: ProductLightToolLine[] = (product.lightTools ?? []).map((l) => ({
        toolId: l.toolId,
        costSnapshot: lightToolsById.get(l.toolId)?.monthlyMaintenanceCost ?? l.costSnapshot,
      }))
      // Dedução recalculada com os custos de hoje (inclui os leves diretos do produto).
      const newShared = analisarLevesCompartilhados(
        newComponentLines,
        newPackagingLines,
        componentsById,
        lightToolsById,
        newDirectLightToolLines,
      )
      // Reavaliar usa os valores-hora de HOJE (settings) para cada perfil.
      const reavaliarSplit = productFinalHumanSplit(product)
      const opRate = hourlyRateForProfile(settings, 'operational')
      const crRate = hourlyRateForProfile(settings, 'creative')
      const finalTotalHours = reavaliarSplit.operationalHours + reavaliarSplit.creativeHours
      const finalCost =
        reavaliarSplit.operationalHours * opRate + reavaliarSplit.creativeHours * crRate
      const blendedRate = blendedHourlyRate(finalCost, finalTotalHours, opRate)
      const directCost = productDirectCost({
        components: newComponentLines,
        packaging: newPackagingLines,
        supplies: newSupplyLines,
        machineAssets: newMachineLines,
        lightTools: newDirectLightToolLines,
        finalHumanTimeHours: finalTotalHours,
        finalHumanHourlyRate: blendedRate,
        lightToolDeduction: newShared.deduction,
      })
      const newPricing = computePricing({
        directCost,
        profitMargin: product.profitMargin,
        marketplace: product.marketplaceId
          ? (marketplaces.find((m) => m.id === product.marketplaceId) ?? null)
          : null,
        desiredNetValue: product.desiredNetValue,
      })

      await updateProduct(wsId, product.id, { isArchived: true })
      const newId = await createProduct(wsId, {
        name: product.name,
        category: product.category ?? 'outros',
        supplies: newSupplyLines,
        components: newComponentLines,
        packaging: newPackagingLines,
        machineAssets: newMachineLines,
        lightTools: newDirectLightToolLines,
        finalHumanTimeHours: finalTotalHours,
        finalHumanProfile: dominantHumanProfile(reavaliarSplit.operationalHours, reavaliarSplit.creativeHours),
        finalHumanHourlyRate: blendedRate,
        finalOperationalTimeHours: reavaliarSplit.operationalHours,
        finalCreativeTimeHours: reavaliarSplit.creativeHours,
        finalOperationalHourlyRate: opRate,
        finalCreativeHourlyRate: crRate,
        directCost,
        lightToolDeduction: newShared.deduction,
        profitMargin: product.profitMargin,
        marketplaceId: product.marketplaceId,
        desiredNetValue: product.desiredNetValue,
        salePrice: newPricing.salePrice,
        version: product.version + 1,
        isArchived: false,
      })
      toast.success(`Nova versão criada (v${product.version + 1})`)
      setReassessOpen(false)
      navigate(`/produtos/${newId}`)
    } catch {
      toast.error('Não foi possível salvar. Tente novamente.')
    } finally {
      setActing(false)
    }
  }

  const handleArchive = async () => {
    if (!product) return
    setActing(true)
    try {
      await updateProduct(wsId, product.id, { isArchived: true })
      toast.success('Produto arquivado')
      navigate('/produtos')
    } catch {
      toast.error('Não foi possível salvar. Tente novamente.')
      setActing(false)
    }
  }

  if (loading) {
    return (
      <div>
        <Skeleton className="h-8 w-64 mb-6" />
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 space-y-6">
            <Skeleton className="h-64 w-full" />
            <Skeleton className="h-40 w-full" />
          </div>
          <Skeleton className="h-96 w-full" />
        </div>
      </div>
    )
  }

  if (!product) {
    return (
      <div>
        <div className="flex items-center gap-2 mb-6">
          <button
            type="button"
            onClick={() => navigate('/produtos')}
            className="p-2 hover:bg-rose-100 rounded-lg text-gray-600 transition"
            aria-label="Voltar para Produtos"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <h1 className="text-2xl font-bold text-gray-900">Produto</h1>
        </div>
        <Card>
          <p className="text-sm text-gray-600 mb-4">Produto não encontrado.</p>
          <Button variant="secondary" onClick={() => navigate('/produtos')}>
            Voltar para Produtos
          </Button>
        </Card>
      </div>
    )
  }

  // Mão de obra do acabamento final. F1: produtos novos salvam o valor-hora
  // (finalHumanHourlyRate) — exibimos horas × taxa salva. Documentos legados
  // não têm a taxa: mantém o cálculo anterior ("resto" do custo direto),
  // consistente com o snapshot salvo.
  const directLightCost = (product.lightTools ?? []).reduce((sum, l) => sum + l.costSnapshot, 0)
  let humanCost: number
  if (product.finalHumanHourlyRate != null) {
    humanCost = product.finalHumanTimeHours * product.finalHumanHourlyRate
  } else {
    // directCost = insumos + componentes + embalagens + ativos + leves diretos + mão de obra − dedução.
    const suppliesCost = (product.supplies ?? []).reduce((sum, l) => sum + l.quantity * l.unitCostSnapshot, 0)
    const componentsCost = product.components.reduce((sum, l) => sum + l.quantity * l.unitCostSnapshot, 0)
    const packagingCost = product.packaging.reduce((sum, l) => sum + l.quantity * l.unitCostSnapshot, 0)
    const machineCost = (product.machineAssets ?? []).reduce((sum, l) => sum + (l.timeMinutes / 60) * l.costPerHourSnapshot, 0)
    const lightToolDeduction = product.lightToolDeduction ?? 0
    humanCost = Math.max(product.directCost - suppliesCost - componentsCost - packagingCost - machineCost - directLightCost + lightToolDeduction, 0)
  }
  const profileLabel = product.finalHumanProfile === 'creative' ? 'Criativa' : 'Operacional'
  // Exibição do acabamento final: mostra os dois tempos quando divididos
  // (documentos novos) ou o tempo do perfil (legados).
  const finalSplit = productFinalHumanSplit(product)
  const tempoLabel =
    [
      finalSplit.operationalHours > 0
        ? `Operacional · ${formatMinutes(Math.round(finalSplit.operationalHours * 60))}`
        : null,
      finalSplit.creativeHours > 0
        ? `Criativa · ${formatMinutes(Math.round(finalSplit.creativeHours * 60))}`
        : null,
    ]
      .filter(Boolean)
      .join(' + ') || `${profileLabel} · ${formatMinutes(Math.round(product.finalHumanTimeHours * 60))}`

  // Decomposição do custo direto para o painel lateral: material (componentes +
  // insumos + ativos pesados), depreciação (materiais leves), embalagem e mão
  // de obra (componentes + acabamento final).
  const breakdown = calcularQuebraDeCusto({
    components: product.components,
    packaging: product.packaging,
    supplies: product.supplies ?? [],
    machineAssets: product.machineAssets ?? [],
    lightTools: product.lightTools ?? [],
    finalHumanCost: humanCost,
    lightToolDeduction: product.lightToolDeduction ?? 0,
    componentsById,
  })

  return (
    <div>
      <div className="flex items-center gap-2 mb-6">
        <button
          type="button"
          onClick={() => navigate('/produtos')}
          className="p-2 hover:bg-rose-100 rounded-lg text-gray-600 transition"
          aria-label="Voltar para Produtos"
        >
          <ArrowLeft className="w-5 h-5" />
        </button>
        <h1 className="text-2xl font-bold text-gray-900">{product.name}</h1>
      </div>

      {product.isArchived && (
        <div className="bg-amber-100 border border-amber-300 text-amber-900 rounded-2xl p-4 text-sm flex gap-2 items-center mb-6">
          <Archive className="w-4 h-4 flex-shrink-0" />
          <span>
            Versão arquivada (v{product.version}) — somente leitura. Reavalie para gerar uma nova
            versão.
          </span>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Coluna esquerda — composição + histórico */}
        <div className="lg:col-span-2 space-y-6">
          <Card>
            <h3 className="font-semibold text-gray-900 mb-4">Composição</h3>
            <div className="space-y-2">
              {product.components.map((line, i) => {
                const component = componentsById.get(line.componentId)
                const currentCost = component?.unitCost
                const changed = currentCost != null && Math.abs(currentCost - line.unitCostSnapshot) > 1e-6
                return (
                  <div key={`c-${i}`} className="flex justify-between items-center p-3 rounded-xl bg-rose-50">
                    <div>
                      <p className="font-medium text-gray-900 text-sm">
                        {component?.name ?? 'Componente removido'}
                        {changed && (
                          <span className="text-amber-600 ml-1">
                            (atual: {formatBRL(currentCost)})
                          </span>
                        )}
                      </p>
                      <p className="text-xs text-gray-500">
                        Componente · {line.quantity} un × {formatBRL(line.unitCostSnapshot)}
                      </p>
                    </div>
                    <span className="font-medium text-gray-900 text-sm">
                      {formatBRL(line.quantity * line.unitCostSnapshot)}
                    </span>
                  </div>
                )
              })}
              {product.packaging.map((line, i) => {
                const component = componentsById.get(line.componentId ?? '')
                const currentCost = component?.unitCost
                const changed = currentCost != null && Math.abs(currentCost - line.unitCostSnapshot) > 1e-6
                return (
                  <div key={`p-${i}`} className="flex justify-between items-center p-3 rounded-xl bg-rose-50">
                    <div>
                      <p className="font-medium text-gray-900 text-sm">
                        {component?.name ?? 'Embalagem removida'}
                        {changed && (
                          <span className="text-amber-600 ml-1">
                            (atual: {formatBRL(currentCost)})
                          </span>
                        )}
                      </p>
                      <p className="text-xs text-gray-500">
                        Embalagem · {line.quantity} un × {formatBRL(line.unitCostSnapshot)}
                      </p>
                    </div>
                    <span className="font-medium text-gray-900 text-sm">
                      {formatBRL(line.quantity * line.unitCostSnapshot)}
                    </span>
                  </div>
                )
              })}
              {(product.supplies ?? []).map((line, i) => {
                const supply = suppliesById.get(line.supplyId)
                const currentCost = supply?.averageCost
                const changed = currentCost != null && Math.abs(currentCost - line.unitCostSnapshot) > 1e-6
                return (
                  <div key={`s-${i}`} className="flex justify-between items-center p-3 rounded-xl bg-rose-50">
                    <div>
                      <p className="font-medium text-gray-900 text-sm">
                        {supply?.name ?? 'Insumo removido'}
                        {changed && (
                          <span className="text-amber-600 ml-1">
                            (atual: {formatBRL(currentCost)})
                          </span>
                        )}
                      </p>
                      <p className="text-xs text-gray-500">
                        Insumo · {line.quantity} un × {formatBRL(line.unitCostSnapshot)}
                      </p>
                    </div>
                    <span className="font-medium text-gray-900 text-sm">
                      {formatBRL(line.quantity * line.unitCostSnapshot)}
                    </span>
                  </div>
                )
              })}
              {(product.machineAssets ?? []).map((line, i) => {
                const asset = heavyAssetsById.get(line.assetId)
                const currentCost = asset?.totalCostPerHour
                const changed = currentCost != null && Math.abs(currentCost - line.costPerHourSnapshot) > 1e-6
                return (
                  <div key={`m-${i}`} className="flex justify-between items-center p-3 rounded-xl bg-rose-50">
                    <div>
                      <p className="font-medium text-gray-900 text-sm">
                        {asset?.name ?? 'Ativo removido'}
                        {changed && (
                          <span className="text-amber-600 ml-1">
                            (atual: {formatBRL(currentCost)}/h)
                          </span>
                        )}
                      </p>
                      <p className="text-xs text-gray-500">
                        Ativo pesado · {formatMinutes(line.timeMinutes)} × {formatBRL(line.costPerHourSnapshot)}/h
                      </p>
                    </div>
                    <span className="font-medium text-gray-900 text-sm">
                      {formatBRL((line.timeMinutes / 60) * line.costPerHourSnapshot)}
                    </span>
                  </div>
                )
              })}
              {(product.lightTools ?? []).map((line, i) => {
                const tool = lightToolsById.get(line.toolId)
                const currentCost = tool?.monthlyMaintenanceCost
                const changed = currentCost != null && Math.abs(currentCost - line.costSnapshot) > 1e-6
                return (
                  <div key={`lt-${i}`} className="flex justify-between items-center p-3 rounded-xl bg-rose-50">
                    <div>
                      <p className="font-medium text-gray-900 text-sm">
                        {tool?.name ?? 'Material removido'}
                        {changed && (
                          <span className="text-amber-600 ml-1">
                            (atual: {formatBRL(currentCost)})
                          </span>
                        )}
                      </p>
                      <p className="text-xs text-gray-500">
                        Material leve · custo fixo (manutenção mensal)
                      </p>
                    </div>
                    <span className="font-medium text-gray-900 text-sm">
                      {formatBRL(line.costSnapshot)}
                    </span>
                  </div>
                )
              })}
              {sharedLightTools.infos.length > 0 && (
                <div className="p-3 rounded-xl bg-amber-50 border border-amber-200">
                  <p className="font-medium text-gray-900 text-sm mb-1">
                    Materiais leves compartilhados — contados 1×
                  </p>
                  <p className="text-xs text-gray-500 mb-2">
                    Aparecem em mais de um componente/embalagem (ou em quantidade maior que 1):
                  </p>
                  <div className="space-y-1">
                    {sharedLightTools.infos.map((info) => (
                      <div key={info.toolId} className="flex justify-between items-center text-xs">
                        <span className="text-gray-700">
                          {info.toolName}{' '}
                          <span className="text-gray-500">
                            ({info.occurrences}× {formatBRL(info.unitCost)})
                          </span>
                        </span>
                        <span className="font-medium text-green-700">
                          − {formatBRL(info.deduction)}
                        </span>
                      </div>
                    ))}
                    <div className="flex justify-between items-center border-t border-amber-200 pt-1 text-xs">
                      <span className="font-medium text-gray-900">Dedução total</span>
                      <span className="font-bold text-green-700">
                        − {formatBRL(sharedLightTools.deduction)}
                      </span>
                    </div>
                  </div>
                </div>
              )}
              <div className="flex justify-between items-center p-3 rounded-xl bg-amber-50">
                <div>
                  <p className="font-medium text-gray-900 text-sm">Acabamento final</p>
                  <p className="text-xs text-gray-500">
                    {tempoLabel}
                  </p>
                </div>
                <span className="font-medium text-gray-900 text-sm">{formatBRL(humanCost)}</span>
              </div>
              <div className="flex justify-between items-center pt-2 px-3">
                <span className="font-medium text-gray-900">Custo direto</span>
                <span className="text-lg font-bold text-rose-500">{formatBRL(product.directCost)}</span>
              </div>
            </div>
          </Card>

          <Card>
            <h3 className="font-semibold text-gray-900 mb-4">Histórico de versões</h3>
            <div className="space-y-2">
              {versions.map((v) => (
                <button
                  key={v.id}
                  type="button"
                  onClick={() => v.id !== product.id && navigate(`/produtos/${v.id}`)}
                  className={`w-full text-left border border-rose-200 rounded-xl p-3 flex justify-between items-center transition ${
                    v.id === product.id ? 'bg-rose-50' : 'hover:bg-rose-50 cursor-pointer'
                  }`}
                >
                  <span className="font-medium text-gray-900 text-sm">v{v.version}</span>
                  <span className="text-sm text-gray-500">
                    Criado em {formatDate(asTimestamp(v.createdAt))}
                  </span>
                  <Badge variant={v.isArchived ? 'muted' : 'success'}>
                    {v.isArchived ? 'Arquivado' : 'Ativo'}
                  </Badge>
                </button>
              ))}
            </div>
          </Card>
        </div>

        {/* Coluna direita — precificação + ações */}
        <div className="space-y-6">
          <Card>
            <h3 className="font-semibold text-gray-900 mb-4">Precificação</h3>
            <div className="space-y-4">
              <div>
                <FieldLabel>Margem de lucro (%)</FieldLabel>
                <PercentInput
                  value={margin}
                  onChange={setMargin}
                  disabled={product.isArchived}
                />
              </div>
              <div>
                <FieldLabel htmlFor="marketplace">Marketplace</FieldLabel>
                <Select
                  id="marketplace"
                  value={marketplaceId}
                  onChange={(e) => setMarketplaceId(e.target.value)}
                  disabled={product.isArchived}
                >
                  <option value="">Selecione um marketplace</option>
                  {marketplaces.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name} (
                      {hasFeeTiers(m)
                        ? 'taxa por valor'
                        : `${formatPercent(m.feePercentage)}${m.fixedFee ? ` + ${formatBRL(m.fixedFee)}` : ''}`}
                      )
                    </option>
                  ))}
                </Select>
              </div>
              {pricing && (
                <PricingBreakdown
                  pricing={pricing}
                  directCost={product.directCost}
                  hasMarketplace={!!marketplace}
                  breakdown={breakdown}
                />
              )}
              {product.desiredNetValue != null && (
                <p className="text-xs text-gray-500">
                  Valor líquido desejado: {formatBRL(product.desiredNetValue)}
                </p>
              )}
            </div>
          </Card>

          {!product.isArchived && (
            <Card className="space-y-2">
              <Button className="w-full" onClick={() => navigate(`/produtos/${product.id}/editar`)}>
                Editar produto
              </Button>
              <Button variant="secondary" className="w-full" onClick={() => setReassessOpen(true)}>
                Reavaliar custos
              </Button>
              <Button variant="secondary" className="w-full" onClick={() => setArchiveOpen(true)}>
                Arquivar versão
              </Button>
            </Card>
          )}
        </div>
      </div>

      <ConfirmDialog
        open={reassessOpen}
        onClose={() => setReassessOpen(false)}
        onConfirm={() => void handleReassess()}
        title="Reavaliar custos?"
        body={`A versão atual (v${product.version}) será arquivada e uma nova versão (v${product.version + 1}) será criada com os custos de hoje.`}
        confirmLabel="Reavaliar"
        variant="primary"
        loading={acting}
      />
      <ConfirmDialog
        open={archiveOpen}
        onClose={() => setArchiveOpen(false)}
        onConfirm={() => void handleArchive()}
        title="Arquivar este produto?"
        body={`A versão atual (v${product.version}) ficará somente leitura na tela de arquivados.`}
        confirmLabel="Arquivar"
        variant="danger"
        loading={acting}
      />
    </div>
  )
}
