# Relatório final

A refatoração foi implementada na branch `refactor/financeiro-design-system`. O painel prioriza saldo projetado, receitas e gastos, e mantém a distinção entre realizado e previsto. A interface usa os temas escuro, claro e sistema, três cores de destaque, privacidade persistente, navegação mobile inferior e ações rápidas com os formulários existentes.

As quatro ondas usaram onze subagentes `gpt-6-luna`. A [matriz de responsabilidades](03-responsabilidades.md) registra os arquivos alterados por agente. O principal fez a integração, revisão, correções e validações. O [inventário](00-inventario.md) registra a stack, rotas, referências de baseline e estado inicial. O [Design System](01-design-system.md) e os [padrões de componentes](02-componentes.md) registram as escolhas de arquitetura e os exemplos de uso.

## Validações executadas

| Validação | Resultado |
|---|---|
| Lint do repositório | Passou. O script executa a verificação de tipos de web, API, MCP e Shared |
| Tipagem | Passou, incluindo configurações da web, testes e service worker |
| Build web Next.js | Passou, incluindo o build standalone e rotas de manifesto e service worker |
| Testes Bun sem banco | 158 passaram, 0 falharam, 28 arquivos |
| Chromium, build standalone, URLs com dados sintéticos | 19 verificações de rota no escuro e 17 no claro, sem erros JavaScript ou overflow medido. Escuro a 320, 360, 375, 390, 412, 430, 768, 1024, 1280, 1440 e 1920 px. Claro a 320, 390 e 1440 px |
| Chromium, interações | 16 cenários entre autenticação e MFA, preferência de tema, privacidade, competência, filtro, ordem e paginação, criação e edição de lançamento, transferência, cancelamento, recebimento, pagamento, antecipação, contas, categorias, recorrências, Pluggy e MCP. Também foram conferidos foco, descarte, menus, notificações e estados de API |
| WebKit com perfil iPhone 13 | Painel, Lançamentos, Faturas, Contas, Compras e MCP a 390×844 e 844×390, sem overflow ou erros JavaScript. Tema claro e abertura do formulário mobile com `inputmode="decimal"` conferidos |
| Ampliação amostral | Zoom CSS de 200% em Chromium no Painel, Lançamentos, Contas, MCP e Login, sem overflow global medido. [Medições](evidencias/resultados-zoom.json) |
| Bundle estático | A pasta de chunks gerados passou de 1.724 para 1.760 KiB em disco no build local. Inclui chunks de todas as rotas e não representa tamanho transferido por página |

Evidências estruturadas em [Chromium](evidencias/resultados-chromium.json) e [WebKit](evidencias/resultados-webkit.json). O ambiente web foi iniciado localmente e usou API interceptada ou um servidor de respostas sintéticas. As requisições de teste ficaram no ambiente local e nos mocks.

### Acessibilidade verificada

Teclado, link de salto, foco visível, retorno de foco do atalho após descarte, nomes de botões de ícone, rótulos e estados de formulário, regiões de anúncio, tema e redução de movimento foram exercitados em cenários representativos. A inspeção da árvore acessível verificou o mascaramento dos valores do painel. As verificações numéricas de contraste cobriram tokens centrais. Texto sobre card ficou em 16,32:1 no escuro e 17,03:1 no claro. Texto secundário sobre card ficou em 8,32:1 e 6,30:1, respectivamente. O texto auxiliar do saldo tem 6,38:1 no extremo mais claro do gradiente. Isso cobre os pares verificados e não constitui certificação WCAG.

## Matriz por página

Desktop e Mobile indicam renderização e reflow em Chromium. Nos temas, ✓ indica que a página renderizou na configuração correspondente. A coluna Funcionalidade descreve a abrangência dos testes simulados. Em Acessibilidade, “estrutura” significa inspeção de componentes e rótulos com base compartilhada. Os testes de interação indicados abrangem cenários selecionados.

| Página | Desktop | Mobile | Claro | Escuro | Funcionalidade | Acessibilidade | Status |
|---|---|---|---|---|---|---|---|
| Painel | ✓ | ✓ | ✓ | ✓ | Competência, saldo e estados da API | Teclado e mascaramento na árvore acessível | Validado com fixture |
| Lançamentos | ✓ | ✓ | ✓ | ✓ | Busca, ordenação, paginação, edição, cancelamento e transferência | Controles de ordenação e rótulos | Validado com fixture |
| Receitas previstas | ✓ | ✓ | ✓ | ✓ | Confirmação de recebimento | Estrutura e rótulos | Validado com fixture |
| Faturas | ✓ | ✓ | ✓ | ✓ | Listagem dos três estados existentes | Estrutura da tabela e ações rotuladas | Validado com fixture |
| Detalhe de fatura | ✓ | ✓ | ✓ | ✓ | Consulta aberta/fechada na listagem, detalhe fechado e pago, pagamento simulado | Rótulos de pagamento e tabela | Validado com fixture |
| Compras | ✓ | ✓ | ✓ | ✓ | Compra pendente e moedas distintas renderizadas | Estrutura e rótulos | Validado com fixture |
| Parcelamentos | ✓ | ✓ | ✓ | ✓ | Antecipação, valor e ID das parcelas selecionadas | Checkbox e confirmação | Validado com fixture |
| Empréstimos | ✓ | ✓ | ✓ | ✓ | Consulta e campo indisponível | Estrutura e rótulos | Validado com fixture |
| Recorrências | ✓ | ✓ | ✓ | ✓ | Consulta e cancelamento | Ação e confirmação | Validado com fixture |
| Contas e cartões | ✓ | ✓ | ✓ | ✓ | Conta inativa, reativação, grupos e limite | Rótulos de ações e tabela | Validado com fixture |
| Extrato de cartão | ✓ | ✓ | ✓ | ✓ | Fatura e compra importadas | Estrutura e rótulos | Validado com fixture |
| Categorias | ✓ | ✓ | ✓ | ✓ | Edição com cor preservada | Rótulos e diálogo | Validado com fixture |
| Pluggy | ✓ | ✓ | ✓ | ✓ | Consulta e importação por Item ID | Rótulos e diálogo | Validado com fixture |
| Faturas da Pluggy | ✓ | ✓ | ✓ | ✓ | Consulta e consulta manual simulada | Seções expansíveis e rótulos | Validado com fixture |
| MCP | ✓ | ✓ | ✓ | ✓ | Exemplo com placeholder e botão de cópia | Estrutura e feedback | Validado com fixture |
| Notificações | ✓ | ✓ | ✓ | ✓ | Abertura e fechamento, suíte unitária de avisos | Teclado e nome do gatilho | Validação amostral |
| Login e MFA | ✓ | ✓ | ✓ | ✓ | Redirecionamento sem sessão, login e envio de MFA | Rótulos e erros do formulário | Validado com fixture |
| Aliases da Pluggy | ✓ | ✓ | Redirecionam | ✓ | Resolução para as rotas existentes | Destino conferido | Validado com fixture |

## Problemas e correções

| Prioridade | Página e arquivo | Evidência, impacto e correção aplicada |
|---|---|---|
| P1 | Painel e preferências | A primeira integração acusou erros de tipagem e falhou ao renderizar. As referências e a inicialização do estado foram corrigidas. Tipagem, build e navegador passaram depois da correção |
| P1 | Lançamentos, `tabela-lancamentos.tsx` | A ordenação do cabeçalho desktop ficava sem controle visível no celular. Foram adicionados seletores mobile com o mesmo estado e ordenações, validados com lista de mais de uma página |
| P2 | Contas, `contas.tsx` | A coluna Tipo tinha cabeçalho separado e o tipo estava dentro da célula Conta. As colunas e ações contextuais foram alinhadas |
| P2 | Componentes de tema e formulário | A inicialização podia sobrescrever preferência e a saída podia deixar foco no corpo da página. Foram ajustadas a leitura inicial, a confirmação de descarte e a devolução do foco |
| P2 | Tabelas, matriz visual | Medições imediatamente após redimensionar registraram overflow transitório. A medição após o reflow e a inspeção de capturas não reproduziram o problema nas rotas testadas |

Não foram encontrados P0 ou P1 remanescentes no escopo verificado. A validação isolada detectou uma exceção do Serwist quando o ambiente de teste bloqueava a Service Worker API. Com o worker permitido e um upstream sintético acessível ao WebKit, a exceção desapareceu. O mecanismo existente de service worker foi preservado.

## Comparação visual

| Tela | Antes | Depois |
|---|---|---|
| Painel 1440 px | [Escuro](evidencias/antes-painel-1440.png) | [Escuro](evidencias/depois-painel-1440.png) |
| Painel 390 px | [Escuro](evidencias/antes-painel-390.png) | [Escuro](evidencias/depois-painel-390.png) · [Claro](evidencias/claro-painel-390.png) |
| Login 390 px | [Escuro](evidencias/antes-login-390.png) | [Escuro](evidencias/depois-login-390.png) |

Capturas finais de [Lançamentos](evidencias/depois-movimentos-390.png), [Faturas](evidencias/depois-faturas-390.png), [Contas](evidencias/depois-contas-390.png) e [Pluggy](evidencias/depois-pluggy-390.png) a 390 px. Todas as capturas desta pasta usam fixtures.

## Ajustes posteriores do painel

A [grade alinhada](evidencias/painel-grade-1440.png) foi verificada no Chromium com os cards preenchidos e vazios, em sete larguras de 320 a 1920 px. O card Compras e compromissos ganhou abas de últimas compras e recorrências e parcelas. No navegador, foram verificados ordenação das compras, troca por teclado, permanência da aba ao trocar de competência, mascaramento dos valores e link para Compras. A verificação de tipos da web e nove testes direcionados passaram após esse ajuste.

## Limites e pendências

- Integração com banco, MFA de configuração inicial, SDK Pluggy com instituição real, cliente MCP externo e todas as permutações de permissão dependem de homologação. As suítes com banco executam migrations e truncamento no ambiente de teste e ficaram fora desta execução.
- O modelo WebKit do Playwright cobre o motor do Safari. Teclado virtual, safe areas físicas e experiência com VoiceOver/TalkBack precisam de validação em dispositivos. A inspeção de acessibilidade foi amostral.
- A API de conexões fornece status e validade do consentimento. Horários de última sincronização por instituição dependem de dados adicionais do backend. A tela de faturas importadas exibe a última consulta disponível por cartão.
- O protótipo respondeu HTTP 401. O projeto implementa a identidade descrita na missão.
- A validação inicial partiu da árvore local com base `2642485`. A publicação foi preparada em uma worktree isolada sobre a versão remota `21508fe`, que já inclui Compras e notificações. A árvore local original foi preservada. O PR contém apenas frontend e documentação da refatoração.
- Para uma próxima etapa, adicionar uma suíte visual ao CI com fixtures próprias, ampliar a matriz de permissões em homologação e medir o JavaScript efetivamente transferido por rota.
