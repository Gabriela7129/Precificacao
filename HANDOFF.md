# Handoff do Precificador de Artesanato

Use este arquivo para dar contexto ao iniciar um novo chat de ajustes no projeto.

## Contexto atual

- **Projeto:** PWA em React + Vite + TypeScript + Tailwind + Firebase/Firestore.
- **Pasta local:** `C:\Users\Gabi\Documents\kimi\workspace\precificacao`
- **Workspace ativo:** `th1su6PkVx9Gjwkdocqr` (Laeti Essentia)
- **Login:** Google popup com allowlist de 4 e-mails; sem papéis. Após o login → `/hub` (Hub Laeti).
- **Deploy:** Firebase Hosting em 2 sites do mesmo projeto — `https://precificador-de-artesanato.web.app` e `https://hub-laeti.web.app`
- **Comando de build:** `npm run build`
- **Comando de deploy:** `firebase deploy --only hosting,firestore:rules` (publica nos 2 sites)
- **Hub Laeti:** `/hub` seleciona Precificador (`/produtos...`) ou Eventos (`/eventos...`); item "Home" nas sidebars e logo clicável voltam ao hub.

## Regras de negócio

- Custo de insumo = valor total pago ÷ quantidade inicial.
- Custo de componente = insumos + ativos pesados + materiais leves + mão de obra (criativa/operacional).
- Histórico de versões: produto e componente são versionados; ao reavaliar, a versão atual é arquivada e uma nova é criada com custos de hoje.
- Marketplace e lógica de precificação **não devem ser alterados** sem confirmação explícita.
- Documentos legados podem ter `machineAssets`, `lightTools` ou `supplies` ausentes; sempre usar `?? []`.
- Build deve passar antes de qualquer deploy.

## Módulo Eventos (integrado em 12/2026)

- Código em `src/features/eventos/` (subpastas `tabela/`, `graficos/`, `categorias/`, `layout/`); rotas `/eventos*` com `EventosShell` próprio (sidebar Home/Eventos/Tabela/Gráficos).
- Coleções Firestore próprias: `eventos` e `categorias` (sem workspaceId; regras pela allowlist).
- Regras de negócio: transporte (uber=valor; passagem/ônibus=valor×qtd), alimentação ((valor÷comprada)×utilizado), ganhos como lançamentos (1 dia = 3 campos fixos; vários dias = por dia/forma), agregação por tipo no resumo; derivados nunca salvos (`calculations.ts`).
- Import .xlsx aceita o template do app e a planilha legada "Ticket Médio" (linhas TOTAL ignoradas; dias consecutivos fundidos em evento multi-dia; categoria escolhida no diálogo; preview antes de gravar).
- Gráficos: período (mês→ano/personalizado/todos) + categoria + agrupamento + 2 métricas com eixo duplo automático.
- O projeto Firebase antigo `laeti-eventos` foi aposentado (sem dados); a pasta `aplicativos/eventos` ficou como histórico/protótipo.

## Mudanças recentes já deployadas

1. **Aviso de snapshot desatualizado:** no formulário e no detalhe do produto, componentes e embalagens mostram o custo atual entre parênteses quando divergem do snapshot salvo.
2. **Embalagens como componentes:** `SemiFinishedComponent` tem `isPackaging`; formulário de componente tem checkbox; lista de componentes filtra embalagens; produto usa componentes de embalagem. `ProductPackagingLine` mantém `supplyId` opcional para compatibilidade.
3. **Prevenção de duplicatas:** selects de insumos, ativos pesados e materiais leves no componente, e de componentes/embalagens no produto, filtram itens já usados em outras linhas.
4. **Data da primeira compra:** campo `purchaseDate` adicionado ao tipo `Supply`, schema e formulário de novo insumo; padrão é hoje quando não preenchido.

## Arquivos centrais

- `src/types/index.ts` — tipos principais.
- `src/lib/calculations.ts` — cálculos de custo.
- `src/features/componentes/ComponenteFormPage.tsx`, `ComponentesPage.tsx`, `ComponenteDetalhePage.tsx`, `data.ts`.
- `src/features/produtos/ProdutoFormPage.tsx`, `ProdutoDetalhePage.tsx`, `schema.ts`, `pricing.ts`.
- `src/features/insumos/InsumoFormModal.tsx`, `InsumosPage.tsx`, `schemas.ts`, `data.ts`.
- `src/components/ui/SelectSearchable.tsx`.
- `src/services/firestore.ts` — CRUDs e hooks do Firestore.
- `HANDOFF.md` — este arquivo.

---

## Prompt para novo chat

Copie e cole no início de um novo chat de ajustes:

```text
Vamos continuar o projeto de precificação de artesanato. Leia o handoff em C:\Users\Gabi\Documents\kimi\workspace\precificacao\HANDOFF.md para contexto. Confirme que entendeu e espere eu dizer "tudo certo" antes de começar a codar.
```
