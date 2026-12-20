# Componentes e composição

Use `Cabecalho` para um único título de página e agrupe junto dele os controles de contexto. Na tela financeira, apresente primeiro a informação acionável e use detalhes expansíveis para metadados ou ações menos frequentes. Em telas com competência, acople o `SeletorMes` ao estado existente da URL.

## Valores e estados

Use `Dinheiro` para um valor em centavos e `ValorLancamento` para exibir também o tipo de movimento. `Dinheiro` aceita `moeda` quando a integração retorna um código de moeda. As duas apresentações consultam `usePrivacidade()`. Condicione gráficos, eixos, percentuais e tooltips ao mesmo estado. Os campos monetários continuam editáveis e aparecem mascarados enquanto a privacidade está ligada. Mantenha a formatação e os cálculos na fonte existente.

```tsx
<Dinheiro centavos={fatura.totalCentavos} />
<ValorLancamento centavos={lancamento.valorCentavos} tipo={lancamento.tipo} />
```

Use `Status` para os estados de negócio existentes e `Vazio`, `Carregando`, `AlertaErro` e `Consulta` para os estados dos dados. Rótulos e sinais complementam a cor. Um dado indisponível deve continuar distinguível de zero.

## Tabelas e listas

Use `Table` para comparações por coluna. Ative `responsivo` em tabelas que podem virar listas rotuladas no celular e informe `aria-label` na tabela e `data-label` nas células. Use uma única consulta e mantenha as ações disponíveis em todas as larguras. Preserve o alinhamento à direita para valores. Para dados com ação por item, use resumo e detalhe com elementos nativos ou controles acessíveis.

## Formulários e ações

Use `CampoTexto`, `CampoValor` e `CampoSelecao` com rótulo visível, descrições e erros associados. `CampoValor` habilita o teclado decimal. `DialogoFormulario` usa a tela disponível no celular, e `DialogContent painel="inferior"` adapta ações curtas. Use `AcoesRegistro` para comandos secundários por registro. Use `Confirmar` para ações destrutivas e mantenha o erro próximo à confirmação. Preserve os payloads, validações, arredondamentos e consequências financeiras do fluxo existente.

## Navegação

A barra lateral agrupa módulos no desktop. Em telas menores, os atalhos fixos e o painel Mais têm rótulos e sinalizam a rota atual. O conteúdo principal reserva espaço para a navegação inferior e para a área segura do dispositivo.
