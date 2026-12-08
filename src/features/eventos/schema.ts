/**
 * Schema Zod do formulário de evento.
 * Ganhos são armazenados como lançamentos (array); no modo 1 dia a UI usa
 * 3 campos fixos que viram até 1 lançamento por forma no submit.
 */
import { z } from 'zod'

const quantitySchema = z
  .number({ invalid_type_error: 'Obrigatório' })
  .positive('Informe um valor maior que zero')

const moneySchema = z
  .number({ invalid_type_error: 'Obrigatório' })
  .min(0, 'Não pode ser negativo')

export const eventoFormSchema = z
  .object({
    categoria: z.string().min(1, 'Escolha uma categoria'),
    titulo: z.string().min(2, 'Informe um título com pelo menos 2 caracteres'),
    /** "AAAA-MM-DD" (input type=date). */
    dataEvento: z.string().min(1, 'Informe a data do evento'),
    /** Opcional — eventos de vários dias. */
    dataFim: z.string().nullable().optional(),
    local: z.string().nullable().optional(),
    valorEvento: moneySchema.nullable().optional(),
    transporte: z.array(
      z.object({
        id: z.string(),
        tipo: z.enum(['uber', 'passagem', 'onibus']),
        valor: quantitySchema,
        /** Só passagem/ônibus. */
        quantidade: quantitySchema.nullable().optional(),
      }),
    ),
    alimentacao: z.array(
      z.object({
        id: z.string(),
        descricao: z.string().min(1, 'Informe uma descrição'),
        valor: moneySchema,
        quantidadeComprada: quantitySchema,
        utilizado: moneySchema,
      }),
    ),
    demaisGastos: z.array(
      z.object({
        id: z.string(),
        descricao: z.string().min(1, 'Informe uma descrição'),
        valor: quantitySchema,
      }),
    ),
    ganhos: z.array(
      z.object({
        id: z.string(),
        tipo: z.enum(['dinheiro', 'pix', 'cartao']),
        obs: z.string().optional(),
        valor: moneySchema,
        quantidade: moneySchema,
      }),
    ),
  })
  .superRefine((v, ctx) => {
    if (v.dataFim && v.dataEvento && v.dataFim < v.dataEvento) {
      ctx.addIssue({
        code: 'custom',
        path: ['dataFim'],
        message: 'A data de término não pode ser antes do início',
      })
    }
  })

export type EventoFormValues = z.infer<typeof eventoFormSchema>
