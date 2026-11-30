/**
 * Mão de obra dividida por perfil (operacional + criativa).
 *
 * Modelo novo (documentos atuais): tempos e valores-hora separados por perfil.
 * Modelo legado: um único perfil (`humanProfile`/`finalHumanProfile`) com um
 * tempo total — os helpers abaixo fazem o fallback para que documentos antigos
 * continuem funcionando sem migração.
 *
 * Invariante de compatibilidade: ao salvar, os campos agregados legados
 * continuam gravados — tempo TOTAL e valor-hora MESCLADO (custo total / horas
 * totais) — de modo que `horas × valor-hora` continue igual ao custo de mão
 * de obra em todo o código que lê o modelo antigo.
 */
import type { HumanProfile } from '../types'

export interface HumanSplitHours {
  operationalHours: number
  creativeHours: number
}

/** Divisão do tempo de mão de obra de um componente (fallback legado por perfil). */
export function componentHumanSplit(c: {
  humanProfile: HumanProfile
  humanTimeHours: number
  operationalTimeHours?: number
  creativeTimeHours?: number
}): HumanSplitHours {
  if (c.operationalTimeHours != null || c.creativeTimeHours != null) {
    return {
      operationalHours: c.operationalTimeHours ?? 0,
      creativeHours: c.creativeTimeHours ?? 0,
    }
  }
  return c.humanProfile === 'creative'
    ? { operationalHours: 0, creativeHours: c.humanTimeHours }
    : { operationalHours: c.humanTimeHours, creativeHours: 0 }
}

/** Divisão do tempo do acabamento final de um produto (fallback legado por perfil). */
export function productFinalHumanSplit(p: {
  finalHumanProfile: HumanProfile
  finalHumanTimeHours: number
  finalOperationalTimeHours?: number
  finalCreativeTimeHours?: number
}): HumanSplitHours {
  if (p.finalOperationalTimeHours != null || p.finalCreativeTimeHours != null) {
    return {
      operationalHours: p.finalOperationalTimeHours ?? 0,
      creativeHours: p.finalCreativeTimeHours ?? 0,
    }
  }
  return p.finalHumanProfile === 'creative'
    ? { operationalHours: 0, creativeHours: p.finalHumanTimeHours }
    : { operationalHours: p.finalHumanTimeHours, creativeHours: 0 }
}

/** Perfil dominante (para os campos legados): o que tem mais tempo. */
export function dominantHumanProfile(operationalHours: number, creativeHours: number): HumanProfile {
  return creativeHours > operationalHours ? 'creative' : 'operational'
}

/**
 * Valor-hora mesclado: mantém o invariante `totalHoras × valorMesclado = custo`.
 * Sem horas, usa o fallback (valor-hora operacional resolvido).
 */
export function blendedHourlyRate(
  humanCost: number,
  totalHours: number,
  fallback: number,
): number {
  return totalHours > 0 ? humanCost / totalHours : fallback
}

/**
 * Snapshot F1 do valor-hora por perfil na EDIÇÃO: usa o campo novo quando
 * existe; em documento legado, o valor-hora único pertence ao perfil gravado.
 */
export function savedRateForProfile(
  profile: HumanProfile,
  splitRate: number | undefined,
  legacyProfile: HumanProfile,
  legacyRate: number | undefined,
): number | null {
  return splitRate ?? (legacyProfile === profile ? legacyRate : undefined) ?? null
}
