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

## Integridade e recuperação (24/12/2026)

- Entradas e reavaliações exigem conexão: transações releem a origem, repetem em conflito ou falham sem escrita parcial. Não substituir por dois saves ou por batch calculado com saldo da tela. Recarregar abas antigas após publicação. Não houve migração.
- Auditoria apenas de metadados: `precificador-de-artesanato`, `(default)` Standard, `nam5`. Cloud Billing `billingEnabled=false`; Firestore Admin `backupSchedules` vazio e `locations/nam5/backups` vazio. PITR e proteção contra exclusão do banco desativados. Retenção de versões de 3600 s não equivale a backup. Não foram investigadas cópias externas.
- **Sem backup gerenciado configurado.** [Backups](https://firebase.google.com/docs/firestore/backups), restauração e [PITR](https://firebase.google.com/docs/firestore/pricing) exigem faturamento. Não alterar plano, exportar dados pessoais ou restaurar produção. Proteção de exclusão do banco inteiro não protege documentos; decidir separadamente. Para liberar proteção gerenciada, aprovar antes orçamento, acesso, periodicidade e retenção.
- Ensaio sem rede: dois estados independentes de `@firestore-emulator/server@0.3.15` em memória (`demo-laeti`). Criar insumo, entrada, componente e duas versões de produto fictícios via `writeV1Document`; serializar nomes e campos de `toV1DocumentObject` em JSON; confirmar destino vazio, importar nele e comparar `toJSON()` integralmente. Cinco documentos iguais, inclusive referências, custo e flags. Não valida todos os tipos, regras ou backup nativo. Emulador oficial local respondeu HTTP 503 e gRPC falhou; repetir exportação/importação oficial em ambiente isolado funcional com dados sintéticos.
- Em incidente: interromper gravações, registrar horário UTC e escopo, verificar imediatamente versões disponíveis e cópias. Com autorização e backup disponível, restaurar **somente em banco novo isolado**, sem clientes ou automações de produção; validar contagens, IDs, referências, saldos, histórico, snapshots e versões ativas, além das regras antes de qualquer acesso. Comparar alterações posteriores ao ponto recuperado. Qualquer retorno à produção exige aprovação independente, plano de reversão e conferência posterior.

### Backup manual Laeti v1 (24/12/2026, implementação local)

- Hub → Segurança e Backup (`/backup`, `RequireAuth`). Sem agendamento, Cloud Functions, cobrança adicional, escrita no Firestore ou acesso ao OneDrive. Esperar a sincronização das edições; gerar com senha exclusiva de pelo menos 12 caracteres, guardada em separado. Sem recuperação da senha. Salvar `Laeti_AAAA-MM-DD_HH-MM-SS.laeti` em pasta privada do OneDrive, aguardar sincronização e **conferir o arquivo salvo**. Manter cópias anteriores. Gerar não garante download, sincronização nem recuperação.
- Aviso semanal baseado no instante dos dados da cópia conferida (não na data da conferência). `localStorage` por navegador e origem, chave `laeti.backup.v1`: últimas 30 operações, apenas instante da cópia, instante da ação e indicador de conferência. Não é auditoria compartilhada. Conferência local não compara com a base atual; referências ausentes são avisos, inclusive em históricos. Sem conteúdo, senha ou token persistido pelo módulo fora do arquivo criptografado.
- `src/features/backup/reader.ts`: REST Firestore v1 com ID token do Firebase Auth e regras existentes. `batchGet` do workspace fixo fornece `readTime` comum para `runQuery` por `__name__` (200 por página). `settings`, `marketplaces`, `lightTools`, `heavyAssets`, `supplyCategories`, `supplies`, `supplyEntries`, `semiFinishedComponents`, `products` filtrados por `workspaceId`; `eventos` e `categorias` globais. Nunca `users`, subcoleções, Auth ou configuração de infraestrutura. Consome leituras da cota Spark; falta de conexão, expiração do instante, permissão, resposta inválida ou cota interrompem sem exportação parcial. Não usar fallback de cache.
- `archive.ts`: limite 64 MiB em memória. Cabeçalho ASCII fixo v1 autenticado como AAD, sal aleatório de 16 bytes, IV aleatório de 12, texto cifrado com tag de 16 bytes. Web Crypto PBKDF2-SHA256 600.000 iterações sobre senha UTF-8, AES-256-GCM. JSON UTF-8 interno `{version, project, readTime, groups, counts}`; `groups` contém documentos REST tipados completos. Não converter por modelos da interface nem recalcular snapshots.
- Recuperação **somente assistida**: preservar original, abrir localmente com `openBackup(bytes, senha, projetoDeOrigem)` e revisar `inspect` antes de qualquer importação. Em destino novo, vazio e isolado, mapear caminhos e referências internas para o destino, mantendo IDs e `fields` tipados; `createTime`/`updateTime` do sistema são metadados da origem, não campos graváveis. Seguir o protocolo de incidente acima. Não existe importador nem botão de restauração no Hub.
- `backup.test.ts`: dados sintéticos, reconstrução em memória, validação de escopo e falhas. Chrome isolado com Firebase simulado: download, conferência local, histórico e aviso em telas de 375 e 1050 px. Não testado em banco real, nem com sincronização OneDrive ou recuperação em banco oficial. Antes de confiar como única cópia, ensaiar em projeto isolado com dados fictícios e regras equivalentes.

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
