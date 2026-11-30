/**
 * Camada de dados do módulo Componentes.
 *
 * Consome SOMENTE o contrato de `src/services/firestore.ts` (hooks tipados +
 * create/update tipados). O que o contrato não cobre — settings como doc
 * único e o recálculo ao vivo da composição — é implementado aqui.
 */

import {
  createComponent,
  deleteComponent,
  updateComponent,
  useHeavyAssets,
  useLightTools,
  useSettings,
  useSupplies,
} from '../../services/firestore'
import { componentUnitCost } from '../../lib/calculations'
import { blendedHourlyRate, componentHumanSplit, dominantHumanProfile } from '../../lib/humanTime'
import type {
  ComponentLightToolLine,
  ComponentMachineLine,
  ComponentSupplyLine,
  HeavyAsset,
  HumanProfile,
  LightTool,
  SemiFinishedComponent,
  Supply,
  WithId,
  WorkspaceSettings,
} from '../../types'

// ---------------------------------------------------------------------------
// Hooks de apoio à composição
// ---------------------------------------------------------------------------

/**
 * Settings do workspace ativo. O contrato expõe `settings` como coleção
 * (`useSettings`); na prática há no máximo um doc por workspace.
 */
export function useWorkspaceSettings(): {
  settings: WithId<WorkspaceSettings> | null
  loading: boolean
} {
  const { data, loading } = useSettings()
  return { settings: data[0] ?? null, loading }
}

/** Dados de apoio da composição: insumos ativos, ativos pesados e settings. */
export function useComposicaoData(): {
  supplies: WithId<Supply>[]
  heavyAssets: WithId<HeavyAsset>[]
  lightTools: WithId<LightTool>[]
  settings: WithId<WorkspaceSettings> | null
  loading: boolean
} {
  const suppliesState = useSupplies()
  const assetsState = useHeavyAssets()
  const lightToolsState = useLightTools()
  const { settings, loading: settingsLoading } = useWorkspaceSettings()
  return {
    supplies: suppliesState.data.filter((s) => s.isActive),
    heavyAssets: assetsState.data,
    lightTools: lightToolsState.data.filter((t) => t.isActive),
    settings,
    loading: suppliesState.loading || assetsState.loading || lightToolsState.loading || settingsLoading,
  }
}

// ---------------------------------------------------------------------------
// Recálculo da composição (UI em minutos, cálculo em horas)
// ---------------------------------------------------------------------------

export interface ComposicaoCustoInput {
  /**
   * Linhas em edição. F1 (integridade histórica): quando `unitCostSnapshot`
   * está presente (edição de linha existente), ele é preservado; `null`
   * (linha nova ou entidade trocada) resolve para o custo médio ATUAL.
   */
  supplies: { supplyId: string; quantity: number; unitCostSnapshot?: number | null }[]
  /** Lista de ativos pesados + tempo em minutos (mesma regra de snapshot). */
  machineAssets: { assetId: string; timeMinutes: number; costPerHourSnapshot?: number | null }[]
  /** Lista de materiais leves — custo fixo = manutenção mensal (mesma regra de snapshot). */
  lightTools: { toolId: string; costPerHourSnapshot?: number | null }[]
  /** Tempo de mão de obra OPERACIONAL em minutos (UI). */
  operationalTimeMinutes: number
  /** Tempo de mão de obra CRIATIVA em minutos (UI). */
  creativeTimeMinutes: number
  /**
   * F1: snapshot do valor-hora OPERACIONAL salvo no documento (edição).
   * `null`/ausente (criação, legado ou perfil novo) resolve para as settings.
   */
  operationalHourlyRate?: number | null
  /** F1: snapshot do valor-hora CRIATIVO salvo no documento (edição). */
  creativeHourlyRate?: number | null
}

export interface ComposicaoCusto {
  /** Linhas prontas para persistir, com `unitCostSnapshot` do momento. */
  lines: ComponentSupplyLine[]
  machineLines: ComponentMachineLine[]
  lightToolLines: ComponentLightToolLine[]
  suppliesCost: number
  machineCost: number
  lightToolCost: number
  /** Custo de mão de obra = operacional × valor op. + criativa × valor cr. */
  humanCost: number
  unitCost: number
  /** Tempo TOTAL de mão de obra em horas (campo legado/compatibilidade). */
  humanTimeHours: number
  /** Valor-hora MESCLADO (custo total ÷ horas totais) — campo legado. */
  humanHourlyRate: number
  /** Perfil dominante (campo legado). */
  humanProfile: HumanProfile
  /** Divisão por perfil — persistir nos campos novos. */
  operationalTimeHours: number
  creativeTimeHours: number
  /** Valores-hora efetivamente usados (snapshot preservado ou settings). */
  operationalHourlyRate: number
  creativeHourlyRate: number
}

/**
 * Recalcula o custo da composição. F1 (integridade histórica): snapshots
 * salvos são PRESERVADOS na edição — só linhas novas (ou com entidade
 * trocada) usam os custos atuais de insumos, ativos, materiais leves e
 * settings. "Reavaliar custos" (reavaliarComponente) é a única porta que
 * ignora snapshots e usa tudo de hoje. Toda a matemática passa por
 * `calculations.ts`; aqui só resolvemos as referências e convertemos
 * minutos → horas.
 */
export function calcularCustoComposicao(
  input: ComposicaoCustoInput,
  supplies: WithId<Supply>[],
  heavyAssets: WithId<HeavyAsset>[],
  lightTools: WithId<LightTool>[],
  settings: WithId<WorkspaceSettings> | null,
): ComposicaoCusto {
  // Mão de obra dividida por perfil: cada tempo usa o seu valor-hora.
  const operationalTimeHours = input.operationalTimeMinutes / 60
  const creativeTimeHours = input.creativeTimeMinutes / 60
  const humanTimeHours = operationalTimeHours + creativeTimeHours

  // F1: preserva o valor-hora de cada perfil salvo na composição; fallback
  // (criação, legado ou perfil usado pela 1ª vez) usa as settings atuais.
  const operationalHourlyRate = input.operationalHourlyRate ?? (settings?.hourlyOperational ?? 0)
  const creativeHourlyRate = input.creativeHourlyRate ?? (settings?.hourlyCreative ?? 0)

  // F1: snapshot preservado na edição; linha nova usa o custo médio atual.
  const lines: ComponentSupplyLine[] = input.supplies
    .filter((l) => l.supplyId !== '')
    .map((l) => ({
      supplyId: l.supplyId,
      quantity: l.quantity,
      unitCostSnapshot:
        l.unitCostSnapshot ?? supplies.find((s) => s.id === l.supplyId)?.averageCost ?? 0,
    }))

  // Ativos pesados: tempo em minutos → horas + snapshot preservado/atual.
  const machineLines: ComponentMachineLine[] = input.machineAssets
    .filter((l) => l.assetId !== '')
    .map((l) => {
      const asset = heavyAssets.find((a) => a.id === l.assetId)
      return {
        assetId: l.assetId,
        timeMinutes: l.timeMinutes,
        costPerHourSnapshot: l.costPerHourSnapshot ?? asset?.totalCostPerHour ?? 0,
      }
    })

  // Materiais leves: custo FIXO por item = manutenção mensal (valor pago × taxa %).
  // `timeMinutes` é salvo como 0 (legado); o custo não depende de tempo.
  const lightToolLines: ComponentLightToolLine[] = input.lightTools
    .filter((l) => l.toolId !== '')
    .map((l) => {
      const tool = lightTools.find((t) => t.id === l.toolId)
      return {
        toolId: l.toolId,
        timeMinutes: 0,
        costPerHourSnapshot: l.costPerHourSnapshot ?? tool?.monthlyMaintenanceCost ?? 0,
      }
    })

  const suppliesCost = lines.reduce((sum, l) => sum + l.quantity * l.unitCostSnapshot, 0)
  const machineCost = machineLines.reduce(
    (sum, l) => sum + (l.timeMinutes / 60) * l.costPerHourSnapshot,
    0,
  )
  const lightToolCost = lightToolLines.reduce((sum, l) => sum + l.costPerHourSnapshot, 0)
  const humanCost =
    operationalTimeHours * operationalHourlyRate + creativeTimeHours * creativeHourlyRate
  // Campos legados/compatibilidade: tempo TOTAL e valor-hora MESCLADO —
  // mantém o invariante humanTimeHours × humanHourlyRate = humanCost.
  const humanHourlyRate = blendedHourlyRate(humanCost, humanTimeHours, operationalHourlyRate)
  const humanProfile = dominantHumanProfile(operationalTimeHours, creativeTimeHours)

  const unitCost = componentUnitCost({
    supplies: lines,
    machineAssets: machineLines.map((l) => ({
      assetId: l.assetId,
      timeHours: l.timeMinutes / 60,
      costPerHour: l.costPerHourSnapshot,
    })),
    lightTools: lightToolLines.map((l) => ({
      toolId: l.toolId,
      cost: l.costPerHourSnapshot,
    })),
    humanTimeHours,
    humanHourlyRate,
  })

  return { lines, machineLines, lightToolLines, suppliesCost, machineCost, lightToolCost, humanCost, unitCost, humanTimeHours, humanHourlyRate, humanProfile, operationalTimeHours, creativeTimeHours, operationalHourlyRate, creativeHourlyRate }
}

// ---------------------------------------------------------------------------
// Duplicação: cria um componente novo (v1) com a mesma composição e snapshots
// ---------------------------------------------------------------------------

/**
 * Cria uma cópia do componente como NOVO documento: mesma composição,
 * snapshots e custo unitário, nome com sufixo "(cópia)", `version: 1` e
 * histórico independente. O original permanece intacto. Retorna o id da cópia.
 */
export async function duplicarComponente(
  wsId: string,
  origem: WithId<SemiFinishedComponent>,
): Promise<string> {
  const split = componentHumanSplit(origem)
  // F1: preserva os valores-hora por perfil. Legado (sem split de valores)
  // herda humanHourlyRate no perfil que tem tempo.
  const opRate =
    origem.operationalHourlyRate ??
    (split.operationalHours > 0 ? origem.humanHourlyRate : undefined)
  const crRate =
    origem.creativeHourlyRate ??
    (split.creativeHours > 0 ? origem.humanHourlyRate : undefined)
  return createComponent(wsId, {
    name: `${origem.name} (cópia)`,
    isPackaging: origem.isPackaging ?? false,
    supplies: (origem.supplies ?? []).map((l) => ({ ...l })),
    machineAssets: (origem.machineAssets ?? []).map((l) => ({ ...l })),
    lightTools: (origem.lightTools ?? []).map((l) => ({ ...l })),
    humanTimeHours: origem.humanTimeHours,
    humanProfile: origem.humanProfile,
    operationalTimeHours: split.operationalHours,
    creativeTimeHours: split.creativeHours,
    ...(origem.humanHourlyRate != null ? { humanHourlyRate: origem.humanHourlyRate } : {}),
    ...(opRate != null ? { operationalHourlyRate: opRate } : {}),
    ...(crRate != null ? { creativeHourlyRate: crRate } : {}),
    unitCost: origem.unitCost,
    version: 1,
    isArchived: false,
  })
}

// ---------------------------------------------------------------------------
// Reavaliação (integridade histórica): arquiva a versão atual e cria a próxima
// ---------------------------------------------------------------------------

/**
 * Marca o documento atual como `isArchived: true` e cria uma NOVA versão
 * (`version + 1`) com a mesma composição, mas com snapshots e custo unitário
 * recalculados com os custos de hoje. Retorna o id da nova versão.
 */
export async function reavaliarComponente(
  wsId: string,
  atual: WithId<SemiFinishedComponent>,
  supplies: WithId<Supply>[],
  heavyAssets: WithId<HeavyAsset>[],
  lightTools: WithId<LightTool>[],
  settings: WithId<WorkspaceSettings> | null,
): Promise<string> {
  // F1: Reavaliar é a única porta que ignora snapshots — sem passar os
  // snapshots salvos, tudo resolve para os custos de HOJE (comportamento
  // previsto no documento de requisitos §5).
  const split = componentHumanSplit(atual)
  const custo = calcularCustoComposicao(
    {
      supplies: (atual.supplies ?? []).map((l) => ({ supplyId: l.supplyId, quantity: l.quantity })),
      machineAssets: (atual.machineAssets ?? []).map((l) => ({ assetId: l.assetId, timeMinutes: l.timeMinutes })),
      lightTools: (atual.lightTools ?? []).map((l) => ({ toolId: l.toolId })),
      operationalTimeMinutes: split.operationalHours * 60,
      creativeTimeMinutes: split.creativeHours * 60,
    },
    supplies,
    heavyAssets,
    lightTools,
    settings,
  )

  await updateComponent(wsId, atual.id, { isArchived: true })
  return createComponent(wsId, {
    name: atual.name,
    isPackaging: atual.isPackaging ?? false,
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
    version: atual.version + 1,
    isArchived: false,
  })
}

// ---------------------------------------------------------------------------
// Exclusão: remove o componente e TODAS as suas versões (mesmo nome)
// ---------------------------------------------------------------------------

/**
 * Exclui um componente e todas as suas versões arquivadas (documentos com o
 * mesmo `name`). Produtos que o referenciam passam a exibir "Componente
 * removido" (o custo fica preservado no snapshot). Retorna quantos documentos
 * foram removidos.
 */
export async function excluirComponente(
  wsId: string,
  componente: WithId<SemiFinishedComponent>,
  todos: WithId<SemiFinishedComponent>[],
): Promise<number> {
  const versoes = todos.filter((c) => c.name === componente.name)
  const alvos = versoes.length > 0 ? versoes : [componente]
  await Promise.all(alvos.map((v) => deleteComponent(wsId, v.id)))
  return alvos.length
}
