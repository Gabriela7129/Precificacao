/**
 * Tipos principais do app Eventos.
 */
import type { FieldValue } from 'firebase/firestore'

export type { WithId } from '../../types'

/** Doc `users/{uid}` (criado no primeiro login). */
export interface AppUser {
  uid: string
  email: string | null
  displayName: string | null
  photoURL: string | null
  createdAt: FieldValue | Date | null
}

export type TipoTransporte = 'uber' | 'passagem' | 'onibus'
export type TipoGanho = 'dinheiro' | 'pix' | 'cartao'

/** Linha de transporte. Uber: valor total. Passagem/ônibus: valor unitário × quantidade. */
export interface LinhaTransporte {
  id: string
  tipo: TipoTransporte
  valor: number
  /** Só passagem/ônibus (padrão 1). */
  quantidade?: number
}

/** Linha de alimentação. Total = (valor ÷ quantidadeComprada) × utilizado. */
export interface LinhaAlimentacao {
  id: string
  descricao: string
  valor: number
  quantidadeComprada: number
  utilizado: number
}

/** Gasto livre que não entra em nenhuma categoria. */
export interface LinhaDemaisGastos {
  id: string
  descricao: string
  valor: number
}

/**
 * Lançamento de ganho. Evento de 1 dia: até 1 linha por forma.
 * Vários dias: um lançamento por dia/forma (obs = "sábado" etc.).
 */
export interface LancamentoGanho {
  id: string
  tipo: TipoGanho
  /** Opcional — ex.: dia da semana em eventos de vários dias. */
  obs?: string
  valor: number
  /** Nº de vendas do lançamento. */
  quantidade: number
}

export interface Evento {
  /** Nome da categoria (doc em `categorias`). */
  categoria: string
  titulo: string
  /** Data de início — "AAAA-MM-DD". */
  dataEvento: string
  /** Data de término (opcional, ≥ dataEvento) — eventos de vários dias. */
  dataFim?: string | null
  local?: string | null
  /** Preço do evento (inscrição/mesa). Ausente = 0. */
  valorEvento?: number | null
  transporte?: LinhaTransporte[] | null
  alimentacao?: LinhaAlimentacao[] | null
  demaisGastos?: LinhaDemaisGastos[] | null
  ganhos?: LancamentoGanho[] | null
  createdAt?: FieldValue | Date | null
  updatedAt?: FieldValue | Date | null
}

/** Doc `categorias/{id}` — lista gerenciável de categorias de evento. */
export interface Categoria {
  nome: string
  createdAt?: FieldValue | Date | null
}
