import { describe, expect, it } from 'vitest'
import { blockLabel, blockOf, dateInPeriod, monthIdx, periodOptions } from './periodos'

describe('blocos de período', () => {
  it('trimestre de novembro/2026 = Out–Dez', () => {
    const b = blockOf(monthIdx('2026-11-07'), 3)
    expect(blockLabel(b, 3)).toBe('Out–Dez 2026')
  })
  it('bimestre de agosto/2026 = Jul–Ago', () => {
    const b = blockOf(monthIdx('2026-08-09'), 2)
    expect(blockLabel(b, 2)).toBe('Jul–Ago 2026')
  })
  it('ano gera rótulo só com o ano', () => {
    const b = blockOf(monthIdx('2026-08-09'), 12)
    expect(blockLabel(b, 12)).toBe('2026')
  })
})

describe('periodOptions', () => {
  it('meses únicos mais recentes primeiro', () => {
    const opts = periodOptions(['2026-08-09', '2026-10-11', '2026-11-21'], 'mes')
    expect(opts.map((o) => o.label)).toEqual(['Novembro 2026', 'Outubro 2026', 'Agosto 2026'])
  })
  it('todos/custom não geram opções', () => {
    expect(periodOptions(['2026-08-09'], 'todos')).toEqual([])
    expect(periodOptions(['2026-08-09'], 'custom')).toEqual([])
  })
})

describe('dateInPeriod', () => {
  it('todos aceita qualquer data', () => {
    expect(dateInPeriod('2026-01-01', { gran: 'todos' })).toBe(true)
  })
  it('personalizado respeita De/Até', () => {
    const sel = { gran: 'custom' as const, customIni: '2026-11-21', customFim: '2026-11-29' }
    expect(dateInPeriod('2026-11-21', sel)).toBe(true)
    expect(dateInPeriod('2026-11-30', sel)).toBe(false)
    expect(dateInPeriod('2026-11-20', sel)).toBe(false)
  })
  it('evento de vários dias entra pela data de início', () => {
    const sel = { gran: 'mes' as const, block: `${monthIdx('2026-11-01')}-${monthIdx('2026-11-01')}` }
    expect(dateInPeriod('2026-11-21', sel)).toBe(true)
    expect(dateInPeriod('2026-12-01', sel)).toBe(false)
  })
})
