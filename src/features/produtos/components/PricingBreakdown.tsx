import { formatBRL } from '../../../lib/format'
import { formatPercent } from '../../../lib/format'
import type { PricingResult } from '../pricing'
import type { CostBreakdown } from '../costBreakdown'

export interface PricingBreakdownProps {
  pricing: PricingResult
  directCost: number
  hasMarketplace: boolean
  /** Decomposição do custo direto (material/depreciação/embalagem/mão de obra). */
  breakdown?: CostBreakdown | null
}

/**
 * Breakdown canônico de precificação (design.md 5.12): Custo direto /
 * Margem (R$) / Preço sem taxas / Taxa do marketplace / Preço de venda.
 * O líquido é o próprio preço sem taxas — sem linha separada.
 * Sem fórmulas visíveis — só resultados.
 *
 * F2: no modo reverso (líquido desejado + marketplace), o preço sem taxas É o
 * líquido desejado e a margem exibida é a efetiva — o breakdown fecha sempre
 * (preço sem taxas + taxa = preço de venda). Uma nota indica que a margem foi
 * calculada a partir do líquido desejado, com a referência da margem % abaixo.
 *
 * Taxa por valor: com faixas, nota indicando a faixa usada; se o preço de
 * venda não cair em nenhuma faixa, aviso abaixo do preço de venda com a taxa
 * efetivamente utilizada.
 *
 * Decomposição do custo direto (quando `breakdown` é fornecido):
 * Custo do material (componentes + insumos + ativos pesados), Depreciação
 * (materiais leves − dedução de compartilhamento), Embalagem e Mão de obra
 * (componentes + acabamento final); a soma fecha com o custo direto.
 */
export function PricingBreakdown({ pricing, directCost, hasMarketplace, breakdown }: PricingBreakdownProps) {
  return (
    <div className="border-t border-rose-100 pt-4 space-y-2 text-sm">
      {breakdown ? (
        <>
          <div className="flex justify-between">
            <span className="text-gray-600">Custo do material</span>
            <span className="font-medium text-gray-900">{formatBRL(breakdown.custoMaterial)}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-gray-600">Depreciação</span>
            <span className="font-medium text-gray-900">{formatBRL(breakdown.depreciacao)}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-gray-600">Embalagem</span>
            <span className="font-medium text-gray-900">{formatBRL(breakdown.embalagem)}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-gray-600">Mão de obra</span>
            <span className="font-medium text-gray-900">{formatBRL(breakdown.maoDeObra)}</span>
          </div>
          <div className="flex justify-between border-t border-rose-100 pt-2">
            <span className="font-medium text-gray-900">Custo direto</span>
            <span className="font-semibold text-gray-900">{formatBRL(breakdown.total)}</span>
          </div>
        </>
      ) : (
        <div className="flex justify-between">
          <span className="text-gray-600">Custo direto</span>
          <span className="font-medium text-gray-900">{formatBRL(directCost)}</span>
        </div>
      )}
      <div>
        <div className="flex justify-between">
          <span className="text-gray-600">Margem de lucro</span>
          <span className="font-medium text-gray-900">{formatBRL(pricing.margemValor)}</span>
        </div>
        {pricing.modoReverso && (
          <p className="text-xs text-gray-500 text-right">
            calculada a partir do líquido desejado
          </p>
        )}
      </div>
      <div>
        <div className="flex justify-between">
          <span className="text-gray-600">Preço sem taxas</span>
          <span className="font-medium text-gray-900">{formatBRL(pricing.precoSemTaxas)}</span>
        </div>
        {pricing.modoReverso && (
          <p className="text-xs text-gray-500 text-right">
            pela margem do formulário seria {formatBRL(pricing.precoSemTaxasMargem)}
          </p>
        )}
      </div>
      <div>
        <div className="flex justify-between">
          <span className="text-gray-600">Taxa do marketplace</span>
          <span className="font-medium text-gray-900">
            {hasMarketplace ? formatBRL(pricing.taxaMarketplace) : '—'}
          </span>
        </div>
        {pricing.feeTier && (
          <p className="text-xs text-gray-500 text-right">
            faixa {pricing.feeTier.minValue != null ? formatBRL(pricing.feeTier.minValue) : 'R$ 0'} a{' '}
            {pricing.feeTier.maxValue != null ? formatBRL(pricing.feeTier.maxValue) : 'sem limite'}
          </p>
        )}
      </div>
      <div className="flex justify-between items-center border-t border-rose-100 pt-2">
        <span className="font-medium text-gray-900">Preço de venda</span>
        <span className="text-lg font-bold text-rose-500">{formatBRL(pricing.salePrice)}</span>
      </div>
      {pricing.feeOutOfRange && pricing.feeTier && (
        <p className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-lg p-2">
          O valor do preço de venda não existe nas faixas de taxa do marketplace — utilizado o
          valor de taxa {formatPercent(pricing.feeTier.feePercentage)}
          {pricing.feeTier.fixedFee != null && pricing.feeTier.fixedFee > 0
            ? ` e taxa fixa ${formatBRL(pricing.feeTier.fixedFee)}`
            : ''}{' '}
          (faixa mais próxima).
        </p>
      )}
    </div>
  )
}
