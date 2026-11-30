import { describe, expect, it } from 'vitest'
import { productDirectCost } from '../../lib/calculations'
import { calcularQuebraDeCusto, type ComponenteComposicao } from './costBreakdown'
import type { ProductComponentLine, ProductLightToolLine, ProductMachineLine, ProductPackagingLine, ProductSupplyLine } from '../../types'

/** Componente: insumos 20 + máquina 30 + leve 5 + mão de obra 50 = 105. */
const comp: ComponenteComposicao = {
  supplies: [{ supplyId: 'a', quantity: 2, unitCostSnapshot: 10 }],
  machineAssets: [{ assetId: 'm', timeMinutes: 30, costPerHourSnapshot: 60 }],
  lightTools: [{ toolId: 't', timeMinutes: 0, costPerHourSnapshot: 5 }],
  humanTimeHours: 1,
  humanHourlyRate: 50,
  unitCost: 105,
}

const componentsById = new Map([['c1', comp]])

const componentLines: ProductComponentLine[] = [
  { componentId: 'c1', quantity: 2, unitCostSnapshot: 105 },
]
const packagingLines: ProductPackagingLine[] = [
  { componentId: 'p1', quantity: 1, unitCostSnapshot: 8 },
]
const supplyLines: ProductSupplyLine[] = [{ supplyId: 's1', quantity: 3, unitCostSnapshot: 4 }]
const machineLines: ProductMachineLine[] = [
  { assetId: 'm2', timeMinutes: 15, costPerHourSnapshot: 40 },
]
const lightToolLines: ProductLightToolLine[] = [{ toolId: 't2', costSnapshot: 6 }]
const finalHumanCost = 25
const deduction = 4

describe('calcularQuebraDeCusto', () => {
  it('decompõe o custo direto em material, depreciação, embalagem e mão de obra', () => {
    const b = calcularQuebraDeCusto({
      components: componentLines,
      packaging: packagingLines,
      supplies: supplyLines,
      machineAssets: machineLines,
      lightTools: lightToolLines,
      finalHumanCost,
      lightToolDeduction: deduction,
      componentsById,
    })
    // material: componentes (20+30)×2 + insumos diretos 12 + ativos diretos 10
    expect(b.custoMaterial).toBeCloseTo(122, 6)
    // depreciação: leves do componente 5×2 + leve direto 6 − dedução 4
    expect(b.depreciacao).toBeCloseTo(12, 6)
    expect(b.embalagem).toBeCloseTo(8, 6)
    // mão de obra: componente 50×2 + acabamento final 25
    expect(b.maoDeObra).toBeCloseTo(125, 6)
    expect(b.total).toBeCloseTo(267, 6)
  })

  it('soma dos grupos fecha com productDirectCost', () => {
    const directCost = productDirectCost({
      components: componentLines,
      packaging: packagingLines,
      supplies: supplyLines,
      machineAssets: machineLines,
      lightTools: lightToolLines,
      finalHumanTimeHours: 0.5,
      finalHumanHourlyRate: 50, // 0,5h × 50 = 25
      lightToolDeduction: deduction,
    })
    const b = calcularQuebraDeCusto({
      components: componentLines,
      packaging: packagingLines,
      supplies: supplyLines,
      machineAssets: machineLines,
      lightTools: lightToolLines,
      finalHumanCost: 25,
      lightToolDeduction: deduction,
      componentsById,
    })
    expect(b.total).toBeCloseTo(directCost, 6)
  })

  it('escala as partes quando o snapshot do produto difere do custo atual do componente (F1)', () => {
    const linhas: ProductComponentLine[] = [
      { componentId: 'c1', quantity: 2, unitCostSnapshot: 84 }, // 84/105 = 0,8
    ]
    const b = calcularQuebraDeCusto({
      components: linhas,
      packaging: [],
      finalHumanCost: 0,
      componentsById,
    })
    expect(b.custoMaterial).toBeCloseTo(80, 6) // (20+30)×2×0,8
    expect(b.depreciacao).toBeCloseTo(8, 6) // 5×2×0,8
    expect(b.maoDeObra).toBeCloseTo(80, 6) // 50×2×0,8
    expect(b.total).toBeCloseTo(168, 6) // 2×84
  })

  it('componente removido (sem composição) vai todo para custo do material', () => {
    const b = calcularQuebraDeCusto({
      components: [{ componentId: 'inexistente', quantity: 1, unitCostSnapshot: 42 }],
      packaging: [],
      finalHumanCost: 0,
      componentsById,
    })
    expect(b.custoMaterial).toBeCloseTo(42, 6)
    expect(b.total).toBeCloseTo(42, 6)
  })

  it('componente legado sem valor-hora: mão de obra é o resto do custo unitário', () => {
    const legado: ComponenteComposicao = {
      supplies: [{ supplyId: 'a', quantity: 1, unitCostSnapshot: 30 }],
      machineAssets: [],
      lightTools: [{ toolId: 't', timeMinutes: 60, costPerHourSnapshot: 10 }],
      humanTimeHours: 2,
      humanHourlyRate: undefined,
      unitCost: 100, // 100 − 30 − 10 = 60 de mão de obra
    }
    const b = calcularQuebraDeCusto({
      components: [{ componentId: 'leg', quantity: 1, unitCostSnapshot: 100 }],
      packaging: [],
      finalHumanCost: 0,
      componentsById: new Map([['leg', legado]]),
    })
    expect(b.custoMaterial).toBeCloseTo(30, 6)
    expect(b.depreciacao).toBeCloseTo(10, 6)
    expect(b.maoDeObra).toBeCloseTo(60, 6)
    expect(b.total).toBeCloseTo(100, 6)
  })

  it('depreciação não fica negativa quando a dedução supera os leves', () => {
    const b = calcularQuebraDeCusto({
      components: [],
      packaging: [],
      lightTools: [{ toolId: 't', costSnapshot: 2 }],
      finalHumanCost: 0,
      lightToolDeduction: 5,
      componentsById,
    })
    expect(b.depreciacao).toBe(0)
  })
})
