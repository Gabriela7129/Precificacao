/**
 * Decomposição do custo direto do produto em grupos exibidos no painel
 * lateral de precificação:
 *
 * - Custo do material: componentes (parte de insumos + ativos pesados),
 *   insumos diretos e ativos pesados diretos do produto.
 * - Depreciação: materiais leves (parte dos componentes + diretos), já
 *   descontada a dedução de compartilhamento (contados 1×).
 * - Embalagem: linhas de embalagem do produto (custo cheio).
 * - Mão de obra: mão de obra dentro dos componentes + acabamento final.
 *
 * A soma dos quatro grupos fecha exatamente com `directCost`
 * (productDirectCost): as partes de cada componente são escaladas pela razão
 * snapshot/custo atual do componente (F1 — o produto preserva o snapshot).
 */
import type {
  ComponentLightToolLine,
  ComponentMachineLine,
  ComponentSupplyLine,
  ProductComponentLine,
  ProductLightToolLine,
  ProductMachineLine,
  ProductPackagingLine,
  ProductSupplyLine,
} from '../../types'

/** Composição do componente necessária para a decomposição (compatível com SemiFinishedComponent). */
export interface ComponenteComposicao {
  supplies: ComponentSupplyLine[]
  machineAssets: ComponentMachineLine[]
  lightTools: ComponentLightToolLine[]
  humanTimeHours: number
  /** Legado: componentes antigos podem não ter — deriva-se do resto. */
  humanHourlyRate?: number
  unitCost: number
}

export interface CostBreakdownInput {
  components: ProductComponentLine[]
  packaging: ProductPackagingLine[]
  supplies?: ProductSupplyLine[]
  machineAssets?: ProductMachineLine[]
  lightTools?: ProductLightToolLine[]
  /** Custo do acabamento final (horas × valor-hora efetivo). */
  finalHumanCost: number
  lightToolDeduction?: number
  componentsById: Map<string, ComponenteComposicao>
}

export interface CostBreakdown {
  /** Componentes (insumos + ativos) + insumos diretos + ativos pesados diretos. */
  custoMaterial: number
  /** Materiais leves (componentes + diretos) − dedução de compartilhamento. */
  depreciacao: number
  /** Embalagem colocada no produto. */
  embalagem: number
  /** Mão de obra dos componentes + acabamento final. */
  maoDeObra: number
  /** Soma dos grupos — igual ao custo direto do produto. */
  total: number
}

/** Partes do custo unitário de um componente (usam os snapshots do próprio componente). */
function partesDoComponente(comp: ComponenteComposicao) {
  const supplies = (comp.supplies ?? []).reduce(
    (sum, l) => sum + l.quantity * l.unitCostSnapshot,
    0,
  )
  const machine = (comp.machineAssets ?? []).reduce(
    (sum, l) => sum + (l.timeMinutes / 60) * l.costPerHourSnapshot,
    0,
  )
  const light = (comp.lightTools ?? []).reduce((sum, l) => sum + l.costPerHourSnapshot, 0)
  // Legado sem valor-hora salvo: mão de obra é o resto do custo unitário.
  const human =
    comp.humanHourlyRate != null
      ? comp.humanTimeHours * comp.humanHourlyRate
      : Math.max(comp.unitCost - supplies - machine - light, 0)
  return { supplies, machine, light, human }
}

export function calcularQuebraDeCusto(input: CostBreakdownInput): CostBreakdown {
  let custoMaterial = 0
  let depreciacao = 0
  let embalagem = 0
  let maoDeObra = 0

  // Componentes: decompõe pelas partes do componente, escaladas para o
  // snapshot salvo no produto (se o componente mudou depois da montagem).
  for (const line of input.components ?? []) {
    const lineTotal = line.quantity * line.unitCostSnapshot
    const comp = input.componentsById.get(line.componentId)
    if (!comp || comp.unitCost <= 0) {
      // Componente removido/sem composição conhecida: tudo em custo material.
      custoMaterial += lineTotal
      continue
    }
    const scale = line.unitCostSnapshot / comp.unitCost
    const partes = partesDoComponente(comp)
    custoMaterial += (partes.supplies + partes.machine) * scale * line.quantity
    depreciacao += partes.light * scale * line.quantity
    maoDeObra += partes.human * scale * line.quantity
  }

  // Embalagem: custo cheio das linhas.
  for (const line of input.packaging ?? []) {
    embalagem += line.quantity * line.unitCostSnapshot
  }

  // Insumos e ativos pesados diretos do produto → custo do material.
  for (const line of input.supplies ?? []) {
    custoMaterial += line.quantity * line.unitCostSnapshot
  }
  for (const line of input.machineAssets ?? []) {
    custoMaterial += (line.timeMinutes / 60) * line.costPerHourSnapshot
  }

  // Materiais leves diretos → depreciação (dedução de compartilhamento desconta).
  for (const line of input.lightTools ?? []) {
    depreciacao += line.costSnapshot
  }
  depreciacao -= input.lightToolDeduction ?? 0

  // Acabamento final → mão de obra.
  maoDeObra += input.finalHumanCost

  return {
    custoMaterial,
    depreciacao: Math.max(depreciacao, 0),
    embalagem,
    maoDeObra,
    total: custoMaterial + Math.max(depreciacao, 0) + embalagem + maoDeObra,
  }
}
