import { describe, expect, it } from 'vitest'
import * as XLSX from 'xlsx'
import { parseImportFile } from './importacao'
import { resumoEvento } from '../calculations'

/** Gera um .xlsx em memória no formato legado "Ticket Médio". */
function legadoFile(): File {
  const aoa: (string | number | null)[][] = [
    ['Evento', 'gasto passagem', 'gasto uber', 'gasto onibus', 'Valor', 'Data', 'Cartão', 'qnt cartão', 'pix', 'qnt pix', 'dinheiro', 'qnt dinheiro', 'valor total', 'quantidade total', 'ticket médio'],
    ['O Fuxico Feira', 480, 100, 0, 750, 46347, 117.61, 1, 16, 1, 0, 0, 133.61, 2, 66.8],
    ['O Fuxico Feira', 480, 100, 0, 750, 46348, 271.21, 3, 117, 4, 0, 0, 388.21, 7, 55.46],
    ['TOTAL FUXICO', 480, 100, 0, null, null, 388.82, 4, 133, 5, 0, 0, 521.82, 9, 57.98],
    ['Arp', 60, 0, 0, 75, 46355, 170.29, 3, null, null, 82, 1, 252.29, 4, 63.07],
  ]
  const ws = XLSX.utils.aoa_to_sheet(aoa)
  const wb = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(wb, ws, 'Plan1')
  const buf = XLSX.write(wb, { bookType: 'xlsx', type: 'array' })
  return new File([buf], 'legado.xlsx')
}

describe('importação legada', () => {
  it('detecta o formato, ignora TOTAL e funde dias consecutivos', async () => {
    const result = await parseImportFile(legadoFile(), [])
    expect(result.format).toBe('legado')
    expect(result.ignored).toBe(1) // linha TOTAL FUXICO
    expect(result.drafts).toHaveLength(2)

    const fuxico = result.drafts[0].evento
    expect(fuxico.titulo).toBe('O Fuxico Feira')
    expect(fuxico.dataEvento).toBe('2026-11-21')
    expect(fuxico.dataFim).toBe('2026-11-22')
    expect(fuxico.valorEvento).toBe(750)
    const r = resumoEvento(fuxico)
    expect(r.transporte.total).toBeCloseTo(580, 2) // 480 + 100, contado UMA vez
    expect(r.totalGasto).toBeCloseTo(1330, 2)
    expect(fuxico.ganhos).toHaveLength(4) // 2 formas × 2 dias
    expect(r.ganhos.totalGanho).toBeCloseTo(521.82, 2)
    expect(r.ganhos.totalVendas).toBe(9)
    expect(r.ganhos.ticketMedio).toBeCloseTo(57.98, 2)

    const arp = result.drafts[1].evento
    expect(arp.titulo).toBe('Arp')
    expect(arp.dataEvento).toBe('2026-11-29')
    expect(arp.dataFim ?? null).toBe(null)
    expect(resumoEvento(arp).totalGasto).toBeCloseTo(135, 2)
  })

  it('marca duplicados pelo título + data', async () => {
    const result = await parseImportFile(legadoFile(), [
      { titulo: 'Arp', dataEvento: '2026-11-29' },
    ])
    const arp = result.drafts.find((d) => d.evento.titulo === 'Arp')
    expect(arp?.status).toBe('duplicate')
  })
})
