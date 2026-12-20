# Propriedade de arquivos

Os caminhos de código abaixo partem de `apps/web/src/`. Cada linha designa o único escritor enquanto o trabalho está ativo. Fundação e componentes são contratos somente leitura para os demais agentes. Qualquer mudança fora do recorte deve ser coordenada pelo principal.

| Agente | Escrita exclusiva | Dependência | Aceite | Status / bloqueio |
|---|---|---|---|---|
| 01 | app/globals.css, docs/ui-refactor/01-design-system.md | Inventário | Tokens e temas compatíveis com as classes existentes | Concluído |
| 02 | components/ui, components/*.tsx | 01 | Contratos de UI responsivos e moeda privada | Executado |
| 03 | components/layout, app/auth-shell.tsx, app/layout.tsx, app/providers.tsx, components/preferencias, app/login | 01 | Shell responsivo, preferências e navegação acessível | Executado |
| 04 | features/painel | Barreira 02/03 | Painel prioriza saldo e preserva cálculos | Executado |
| 05 | features/lancamentos, features/receitas | Barreira 02/03 | Filtros, edição, cancelamento e recebimento preservados | Executado |
| 06 | features/faturas, features/compras/compras.tsx, features/parcelamentos | Barreira 02/03 | Estados e ações de cartão preservados | Executado |
| 07 | features/emprestimos, features/recorrencias | Barreira 02/03 | Dados e ações de contratos e séries preservados | Executado |
| 08 | features/contas, features/categorias | Barreira 02/03 | Contas, cartões, extrato e categorias adaptados | Executado |
| 09 | features/pluggy, features/mcp, features/compras/notificacoes.tsx | Barreira 02/03 | Fluxos de integração e notificações preservados | Executado |
| 10 | Somente leitura | 04–09 | Auditoria visual e de acessibilidade com evidências | Executado |
| 11 | Somente leitura | 04–09 | Auditoria de fluxos e regressão com evidências | Executado |
| Principal | Controle, integração, validação e documentação remanescente | Todas as ondas | Validações e relatório final | Concluído |

Todos os agentes podem ler os arquivos necessários ao escopo, incluindo os contratos do Design System. Arquivos de API, dependências, infra e configurações compartilhadas ficam somente para leitura.

## Modelo e contribuição efetiva

Todos os onze subagentes foram executados como `gpt-6-luna`. Os caminhos são conjuntos de arquivos e se referem à área de código atribuída. O principal assumiu os caminhos somente depois da conclusão de seus responsáveis e integrou os ajustes transversais. Os auditores trabalharam em modo somente leitura.

| Agente | Arquivos tocados e reutilização |
|---|---|
| 01 | `app/globals.css`, `docs/ui-refactor/01-design-system.md` |
| 02 | `components/{cabecalho,dialogo-formulario,estados,valor}.tsx`, `components/ui/{alert-dialog,badge,button,card,checkbox,dialog,input,native-select,table}.tsx` |
| 03 | `app/{auth-shell,layout,providers}.tsx`, `app/login/page.tsx`, `components/layout/{adicionar-rapido,navegacao}.tsx`, `components/preferencias/{controles-preferencias,preferencias}.tsx` |
| 04 | `features/painel/{painel,totais,fluxo-do-mes,gastos-por-categoria}.tsx`, com `FaturasAbertas` e cache existentes |
| 05 | `features/lancamentos/{lancamentos,tabela-lancamentos}.tsx` e `features/receitas/receitas.tsx` |
| 06 | `features/faturas/{faturas,fatura-detalhe,pagar-fatura}.tsx`, `features/compras/compras.tsx`, `features/parcelamentos/{parcelamentos,parcelas}.tsx` |
| 07 | `features/emprestimos/emprestimos.tsx` e `features/recorrencias/recorrencias.tsx` |
| 08 | `features/contas/{contas,extrato-cartao}.tsx` e `features/categorias/{categorias,formulario-categoria}.tsx` |
| 09 | `features/pluggy/{conexoes-bancarias,faturas-pluggy}.tsx` e `features/compras/notificacoes.tsx` |
| 10 | Inspeção em navegador, capturas sintéticas e revisão visual |
| 11 | Revisão de estado de integração, componentes e fronteiras com API |
| Principal | Integração dos componentes e domínios, `components/acoes-registro.tsx`, `components/preferencias/configuracao.ts`, `app/pluggy/layout.tsx`, `features/mcp/conexao-mcp.tsx`, documentação, testes, evidências e correções |
