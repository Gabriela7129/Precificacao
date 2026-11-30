import { describe, expect, it } from 'vitest'
import {
  blendedHourlyRate,
  componentHumanSplit,
  dominantHumanProfile,
  productFinalHumanSplit,
  savedRateForProfile,
} from './humanTime'

describe('componentHumanSplit', () => {
  it('documento novo: usa os campos divididos', () => {
    const split = componentHumanSplit({
      humanProfile: 'operational',
      humanTimeHours: 3,
      operationalTimeHours: 1,
      creativeTimeHours: 2,
    })
    expect(split).toEqual({ operationalHours: 1, creativeHours: 2 })
  })

  it('legado operacional: todo o tempo vai para operacional', () => {
    const split = componentHumanSplit({
      humanProfile: 'operational',
      humanTimeHours: 2.5,
    })
    expect(split).toEqual({ operationalHours: 2.5, creativeHours: 0 })
  })

  it('legado criativo: todo o tempo vai para criativa', () => {
    const split = componentHumanSplit({
      humanProfile: 'creative',
      humanTimeHours: 1.25,
    })
    expect(split).toEqual({ operationalHours: 0, creativeHours: 1.25 })
  })
})

describe('productFinalHumanSplit', () => {
  it('documento novo: usa os campos divididos', () => {
    const split = productFinalHumanSplit({
      finalHumanProfile: 'creative',
      finalHumanTimeHours: 3,
      finalOperationalTimeHours: 2,
      finalCreativeTimeHours: 1,
    })
    expect(split).toEqual({ operationalHours: 2, creativeHours: 1 })
  })

  it('legado: deriva do perfil gravado', () => {
    expect(
      productFinalHumanSplit({ finalHumanProfile: 'creative', finalHumanTimeHours: 0.5 }),
    ).toEqual({ operationalHours: 0, creativeHours: 0.5 })
  })
})

describe('dominantHumanProfile', () => {
  it('criativa domina quando tem mais tempo', () => {
    expect(dominantHumanProfile(1, 2)).toBe('creative')
  })
  it('operacional domina em empate ou maioria', () => {
    expect(dominantHumanProfile(2, 2)).toBe('operational')
    expect(dominantHumanProfile(3, 1)).toBe('operational')
  })
})

describe('blendedHourlyRate', () => {
  it('mantém o invariante horas × valor = custo', () => {
    // 1h operacional a R$20 + 2h criativa a R$50 = R$120 em 3h → R$40/h
    const cost = 1 * 20 + 2 * 50
    const blended = blendedHourlyRate(cost, 3, 20)
    expect(blended).toBeCloseTo(40, 6)
    expect(3 * blended).toBeCloseTo(cost, 6)
  })

  it('sem horas, usa o fallback', () => {
    expect(blendedHourlyRate(0, 0, 25)).toBe(25)
  })
})

describe('savedRateForProfile', () => {
  it('documento novo: usa o snapshot do perfil', () => {
    expect(savedRateForProfile('operational', 18, 'creative', 99)).toBe(18)
    expect(savedRateForProfile('creative', 42, 'operational', 99)).toBe(42)
  })

  it('legado: o valor único pertence ao perfil gravado', () => {
    expect(savedRateForProfile('creative', undefined, 'creative', 33)).toBe(33)
    expect(savedRateForProfile('operational', undefined, 'creative', 33)).toBe(null)
  })

  it('sem snapshot nenhum: null (resolve para settings)', () => {
    expect(savedRateForProfile('operational', undefined, 'operational', undefined)).toBe(null)
  })
})
