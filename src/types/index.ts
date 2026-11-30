/**
 * Modelos Firestore do Precificador de Artesanato.
 * Fonte de verdade: docs/documento-requisitos.md (seção 6).
 *
 * Convenções:
 * - Todas as coleções de dados têm o campo `workspaceId` (escopo de workspace).
 * - Datas de formulário (purchaseDate, date) são strings ISO "yyyy-mm-dd".
 * - Campos `createdAt`/`updatedAt` são timestamps do servidor (Firestore).
 * - `WithId<T>` é o tipo retornado pelos serviços/hooks (doc id + dados).
 */

export type WithId<T> = T & { id: string }

// ---------------------------------------------------------------------------
// users
// ---------------------------------------------------------------------------
export interface AppUser {
  uid: string
  email: string | null
  displayName: string | null
  photoURL: string | null
  createdAt: unknown // serverTimestamp
}

// ---------------------------------------------------------------------------
// workspaces (workspace único compartilhado por todos os usuários autorizados)
// ---------------------------------------------------------------------------
export interface Workspace {
  name: string
  createdAt: unknown // serverTimestamp
}

// ---------------------------------------------------------------------------
// settings (um doc por workspace)
// ---------------------------------------------------------------------------
export interface WorkspaceSettings {
  workspaceId: string
  desiredSalary: number
  productiveHoursPerWeek: number
  hourlyOperational: number
  hourlyCreative: number
  /** R$/kWh. `null` = não calcular energia. */
  electricityRate: number | null
  /** Taxa % de manutenção de materiais leves (padrão 7). */
  lightMaintenanceRate: number
  updatedAt: unknown
}

// ---------------------------------------------------------------------------
// lightTools (materiais leves, itens até R$ 500)
// ---------------------------------------------------------------------------
export interface LightTool {
  workspaceId: string
  name: string
  purchaseValue: number
  /** "yyyy-mm-dd" */
  purchaseDate: string
  /** purchaseValue × lightMaintenanceRate/100 (snapshot do cadastro). */
  monthlyMaintenanceCost: number
  isActive: boolean
}

// ---------------------------------------------------------------------------
// heavyAssets (ativos pesados, itens acima de R$ 500)
// ---------------------------------------------------------------------------
export interface HeavyAsset {
  workspaceId: string
  name: string
  purchaseValue: number
  /** "yyyy-mm-dd" */
  purchaseDate: string
  usefulLifeMonths: number
  powerWatts: number
  /** R$/kWh no momento do cadastro. `null` = energia/hora = 0. */
  electricityRate: number | null
  depreciationPerHour: number
  energyCostPerHour: number
  totalCostPerHour: number
}

// ---------------------------------------------------------------------------
// supplyCategories
// ---------------------------------------------------------------------------
export interface SupplyCategory {
  workspaceId: string
  name: string
  isDefault: boolean
  order: number
}

// ---------------------------------------------------------------------------
// supplies (insumos / consumíveis)
// ---------------------------------------------------------------------------
export interface Supply {
  workspaceId: string
  name: string
  /** Unidade de medida livre (ex.: "folha", "cm", "g", "unidade"). */
  unit: string
  categoryId: string
  currentStock: number
  /** Custo médio ponderado por unidade. */
  averageCost: number
  /** currentStock × averageCost. */
  totalStockValue: number
  /** Data da primeira compra/cadastro em "yyyy-mm-dd". */
  purchaseDate: string
  isActive: boolean
}

// ---------------------------------------------------------------------------
// supplyEntries (entradas de estoque / compras)
// ---------------------------------------------------------------------------
export interface SupplyEntry {
  workspaceId: string
  supplyId: string
  quantity: number
  totalValue: number
  /** totalValue / quantity. */
  unitCost: number
  /** "yyyy-mm-dd" — data da compra. */
  date: string
  note: string
}

// ---------------------------------------------------------------------------
// marketplaces
// ---------------------------------------------------------------------------
/** Faixa de taxa por valor do produto na plataforma (toggle "Taxa por valor"). */
export interface MarketplaceFeeTier {
  /** Valor mínimo da faixa (R$), inclusive. null = sem limite inferior. */
  minValue: number | null
  /** Valor máximo da faixa (R$), inclusive. null = sem limite superior. */
  maxValue: number | null
  /** Taxa percentual da faixa (ex.: 20 = 20%). */
  feePercentage: number
  /** Taxa fixa da faixa em R$. null = sem taxa fixa. */
  fixedFee: number | null
}

export interface Marketplace {
  workspaceId: string
  name: string
  /** Taxa percentual (ex.: 20 = 20%). Com `feeTiers` ativo, espelha a primeira faixa (compat). */
  feePercentage: number
  /** Taxa fixa em R$ (ex.: 4). `null`/ausente = sem taxa fixa. */
  fixedFee: number | null
  /**
   * Faixas de taxa por valor de venda. Quando presente e não vazio, o cálculo
   * usa a faixa coerente com o PREÇO DE VENDA (não com o preço sem taxas).
   */
  feeTiers?: MarketplaceFeeTier[] | null
  isDefault: boolean
}

// ---------------------------------------------------------------------------
// semiFinishedComponents (componentes semi-acabados)
// ---------------------------------------------------------------------------
export type HumanProfile = 'operational' | 'creative'

export interface ComponentSupplyLine {
  supplyId: string
  quantity: number
  /** Snapshot do custo médio do insumo na data da composição. */
  unitCostSnapshot: number
}

export interface ComponentMachineLine {
  assetId: string
  timeMinutes: number
  /** Snapshot do custo/hora do ativo na data da composição. */
  costPerHourSnapshot: number
}

export interface ComponentLightToolLine {
  toolId: string
  /** Legado (componentes antigos): minutos de uso. Novos salvam 0 — o custo é fixo. */
  timeMinutes: number
  /** Custo fixo do item na composição = manutenção mensal (valor pago × taxa %). */
  costPerHourSnapshot: number
}

export interface SemiFinishedComponent {
  workspaceId: string
  name: string
  supplies: ComponentSupplyLine[]
  /** Lista de ativos pesados utilizados neste componente. */
  machineAssets: ComponentMachineLine[]
  /** Lista de materiais leves utilizados neste componente. */
  lightTools: ComponentLightToolLine[]
  /**
   * Legado/perfil dominante. Documentos novos gravam o perfil com mais tempo;
   * a divisão real fica em `operationalTimeHours`/`creativeTimeHours`.
   */
  humanProfile: HumanProfile
  /** Tempo de mão de obra TOTAL em horas (operacional + criativa). */
  humanTimeHours: number
  /**
   * Divisão do tempo de mão de obra por perfil (horas). Documentos legados
   * não têm — derivar de `humanProfile` + `humanTimeHours`.
   */
  operationalTimeHours?: number
  creativeTimeHours?: number
  /**
   * Snapshot do valor-hora da mão de obra na data da composição (F1:
   * integridade histórica). Documentos legados não têm — nesse caso o valor
   * hora das settings é usado como fallback.
   */
  humanHourlyRate?: number
  /** F1: snapshots do valor-hora por perfil (documentos novos). */
  operationalHourlyRate?: number
  creativeHourlyRate?: number
  /** Custo unitário calculado (snapshot). */
  unitCost: number
  version: number
  isArchived: boolean
  /** true = este componente é uma embalagem e só aparece na seção de embalagens do produto. */
  isPackaging: boolean
}

// ---------------------------------------------------------------------------
// products (produtos finais)
// ---------------------------------------------------------------------------
export interface ProductComponentLine {
  componentId: string
  quantity: number
  /** Snapshot do custo unitário do componente na data da montagem. */
  unitCostSnapshot: number
}

/** Insumo adicionado diretamente ao produto (detalhe pequeno, ex.: fita de cetim a mais). */
export interface ProductSupplyLine {
  supplyId: string
  quantity: number
  /** Snapshot do custo médio unitário do insumo na data da montagem. */
  unitCostSnapshot: number
}

/** Ativo pesado usado diretamente no produto (tempo de uso × custo/hora). */
export interface ProductMachineLine {
  assetId: string
  timeMinutes: number
  /** Snapshot do custo/hora (R$/h) do ativo na data da montagem. */
  costPerHourSnapshot: number
}

/** Material leve usado diretamente no produto (custo fixo = manutenção mensal). Entra na regra de contagem 1×. */
export interface ProductLightToolLine {
  toolId: string
  /** Snapshot do custo fixo (manutenção mensal) na data da montagem. */
  costSnapshot: number
}

export interface ProductPackagingLine {
  /** Em produtos antigos era supplyId; novos usam componentId. Mantemos ambos opcionais para compatibilidade. */
  supplyId?: string
  componentId?: string
  quantity: number
  /** Snapshot do custo unitário da embalagem na data da montagem. */
  unitCostSnapshot: number
}

/** Categoria do produto final (divisão da lista de produtos). */
export type ProductCategory = 'caderno' | 'amigurumi' | 'outros'

export interface Product {
  workspaceId: string
  name: string
  /** Categoria do produto. Documentos legados não têm — tratados como 'outros'. */
  category?: ProductCategory
  components: ProductComponentLine[]
  packaging: ProductPackagingLine[]
  /** Insumos diretos no produto (opcional — produtos antigos não têm). */
  supplies?: ProductSupplyLine[]
  /** Ativos pesados diretos no produto (tempo de uso × custo/hora). */
  machineAssets?: ProductMachineLine[]
  /** Materiais leves diretos no produto (custo fixo; entram na dedução de repetição). */
  lightTools?: ProductLightToolLine[]
  /** Tempo de mão de obra TOTAL do acabamento final, em horas (operacional + criativa). */
  finalHumanTimeHours: number
  /** Legado/perfil dominante. A divisão real fica em finalOperational/CreativeTimeHours. */
  finalHumanProfile: HumanProfile
  /**
   * Divisão do tempo do acabamento final por perfil (horas). Documentos
   * legados não têm — derivar de `finalHumanProfile` + `finalHumanTimeHours`.
   */
  finalOperationalTimeHours?: number
  finalCreativeTimeHours?: number
  /**
   * Snapshot do valor-hora do acabamento final na data da montagem (F1:
   * integridade histórica). Documentos legados não têm — nesse caso o valor
   * hora das settings é usado como fallback. Em documentos novos é o valor
   * MESCLADO (custo total ÷ horas totais).
   */
  finalHumanHourlyRate?: number
  /** F1: snapshots do valor-hora por perfil (documentos novos). */
  finalOperationalHourlyRate?: number
  finalCreativeHourlyRate?: number
  directCost: number
  /** Dedução dos materiais leves compartilhados entre componentes/embalagens (contados 1×). */
  lightToolDeduction?: number
  /** Margem de lucro em % (ex.: 40 = 40%). */
  profitMargin: number
  marketplaceId: string | null
  /** Valor líquido desejado (cálculo reverso), em R$. */
  desiredNetValue: number | null
  salePrice: number
  version: number
  isArchived: boolean
  createdAt: unknown
  updatedAt: unknown
}
