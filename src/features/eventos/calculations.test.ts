import { describe, expect, it } from 'vitest'
import { resumoEvento, totalLinhaAlimentacao, totalLinhaTransporte } from './calculations'
import type { Evento } from './types'

describe('totalLinhaTransporte', () => {
  it('uber usa o valor direto', () => {
    expect(totalLinhaTransporte({ id: '1', tipo: 'uber', valor: 45 })).toBe(45)
  })
  it('passagem/ônibus multiplicam valor × quantidade', () => {
    expect(totalLinhaTransporte({ id: '2', tipo: 'passagem', valor: 12, quantidade: 2 })).toBe(24)
    expect(totalLinhaTransporte({ id: '3', tipo: 'onibus', valor: 5.5, quantidade: 2 })).toBe(11)
  })
  it('quantidade ausente = 1', () => {
    expect(totalLinhaTransporte({ id: '4', tipo: 'passagem', valor: 12 })).toBe(12)
  })
})

describe('totalLinhaAlimentacao', () => {
  it('exemplo do pão: 10 ÷ 10 × 5 = 5', () => {
    expect(
      totalLinhaAlimentacao({ id: '1', descricao: 'Pão', valor: 10, quantidadeComprada: 10, utilizado: 5 }),
    ).toBe(5)
  })
  it('qtd comprada zero não divide por zero', () => {
    expect(
      totalLinhaAlimentacao({ id: '2', descricao: 'X', valor: 10, quantidadeComprada: 0, utilizado: 5 }),
    ).toBe(0)
  })
})

describe('resumoEvento', () => {
  it('O Fuxico Feira (2 dias, dados reais da planilha)', () => {
    const evento: Evento = {
      categoria: 'Feira',
      titulo: 'O Fuxico Feira',
      dataEvento: '2026-11-21',
      dataFim: '2026-11-22',
      valorEvento: 750,
      transporte: [
        { id: 't1', tipo: 'passagem', valor: 480, quantidade: 1 },
        { id: 't2', tipo: 'uber', valor: 100 },
      ],
      alimentacao: [],
      demaisGastos: [],
      ganhos: [
        { id: 'g1', tipo: 'cartao', obs: '21/11/2026', valor: 117.61, quantidade: 1 },
        { id: 'g2', tipo: 'pix', obs: '21/11/2026', valor: 16, quantidade: 1 },
        { id: 'g3', tipo: 'cartao', obs: '22/11/2026', valor: 271.21, quantidade: 3 },
        { id: 'g4', tipo: 'pix', obs: '22/11/2026', valor: 117, quantidade: 4 },
      ],
    }
    const r = resumoEvento(evento)
    expect(r.transporte.total).toBeCloseTo(580, 2)
    expect(r.totalGasto).toBeCloseTo(1330, 2)
    expect(r.ganhos.porForma.cartao.valor).toBeCloseTo(388.82, 2)
    expect(r.ganhos.porForma.cartao.lancamentos).toBe(2)
    expect(r.ganhos.porForma.pix.valor).toBeCloseTo(133, 2)
    expect(r.ganhos.porForma.dinheiro.valor).toBe(0)
    expect(r.ganhos.totalGanho).toBeCloseTo(521.82, 2)
    expect(r.ganhos.totalVendas).toBe(9)
    expect(r.ganhos.ticketMedio).toBeCloseTo(57.98, 2)
    expect(r.lucroLiquido).toBeCloseTo(-808.18, 2)
  })

  it('documento sem arrays (legado) não quebra', () => {
    const r = resumoEvento({ categoria: 'X', titulo: 'Sem nada', dataEvento: '2026-01-01' })
    expect(r.totalGasto).toBe(0)
    expect(r.ganhos.totalGanho).toBe(0)
    expect(r.ganhos.ticketMedio).toBe(0)
    expect(r.lucroLiquido).toBe(0)
  })
})
