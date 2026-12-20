# Progresso e integração

## Preparação e Onda 1

Inventário e validações de referência concluídos na árvore local que já continha alterações. A branch `refactor/financeiro-design-system` foi criada a partir do mesmo ponto. O protótipo exigiu autorização, então os tokens e a identidade partiram da especificação aprovada. O painel e o login anteriores foram capturados a partir do build de referência, com API interceptada e dados sintéticos.

Luna 01 centralizou paleta, cores de gráfico, contraste e duração. O principal revisou a paleta clara e escura, o contraste das bordas de controles e os tokens do saldo. A escala Geist, os componentes locais de Radix/shadcn e o cache de TanStack Query foram reaproveitados.

## Onda 2 e barreira

Luna 02 revisou componentes de formulário, moeda, tabela, diálogos e estados. Luna 03 trabalhou no shell, na navegação e nas preferências. O principal integrou o atalho de criação, o carregamento da preferência antes da pintura, a confirmação de descarte, o foco e os menus de ação. Tipagem, lint e build da barreira passaram depois das correções. Um teste em Chromium abriu o menu Mais, navegou até Categorias, alternou o tema e abriu o formulário pelo atalho mobile a 320 px.

## Onda 3

Lunas 04–06 e 07–09 trabalharam em duas filas, conforme os slots liberados. O painel usa dados do resumo por competência e as mesmas chaves de cache de Lançamentos e Receitas. O destaque do saldo usa o número retornado pela API. As listagens adaptam uma única árvore à largura. A privacidade utiliza apresentação compartilhada para valores, inclui textos acessíveis e oculta elementos de gráficos que representam valores.

A integração corrigiu a perda de ordenação visível no mobile, rótulos de tabela em Contas, contraste de links e ações, confirmação de antecipação, campos sem dados e um erro de compilação no painel. A sincronização de crédito continua na Pluggy, conforme a árvore inicial. O principal completou a apresentação do MCP.

## Onda 4 e fechamento

Lunas 10 e 11 auditaram em modo somente leitura. Houve inspeção visual em Chromium e revisão de contratos e ações financeiras. O principal confirmou em navegador a origem das medições transitórias de overflow e repetiu a medição após o reflow. As evidências, correções e limites da validação estão em [05-validação](05-validacao.md).

A conexão ao banco de testes foi excluída desta execução porque os helpers do projeto aplicam migrations e truncam tabelas. Todas as requisições das interações no navegador foram simuladas e qualquer API fora do mock apontava para um destino local indisponível.
