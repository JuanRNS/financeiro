# Design system Financeiro

Identidade centrada em superfícies profundas, violeta para ações primárias e ciano como contraste pontual. Geist é a família existente, servida localmente pelo Next. Valores monetários usam alinhamento tabular.

## Tokens globais

Tokens ficam em `apps/web/src/app/globals.css`. Use as classes semânticas Tailwind (`bg-background`, `bg-card`, `text-foreground`, `text-muted-foreground`, `bg-primary`, `text-primary-foreground`, `border-border`, `ring-ring`, `text-receita`, `text-gasto`, `text-aviso`) para que os temas se atualizem sem alterar os componentes.

| Token | Escuro | Claro |
|---|---|---|
| `--background` | `#100E19` | `#F6F5FC` |
| `--background-secondary` | `#151220` | `#EFECF8` |
| `--card` / `--popover` | `#1C192A` / `#252137` | `#FFFFFF` / `#FFFFFF` |
| `--primary` | `#7944E4` | `#6734BD` |
| `--primary-hover` / `--primary-pressed` | `#6935CE` / `#5927B8` | `#5425A4` / `#431B88` |
| `--accent` / `--accent-foreground` | `#30244D` / `#BFA6FF` | `#EEE7FF` / `#5425A4` |
| `--contrast` / `--contrast-foreground` | `#8FDCFF` / `#171125` | `#075C87` / `#FFFFFF` |
| `--foreground` / `--muted-foreground` | `#FAF8FF` / `#B7B1CB` | `#20182F` / `#645C76` |
| `--border` / `--input` | `#353047` / `#756A89` | `#DDD9EA` / `#817694` |
| `--receita` / `--success` | `#6DE5BC` | `#007054` |
| `--gasto` / `--destructive` | `#FF99AB` | `#B12C51` |
| `--aviso` / `--warning` | `#F7C873` | `#895400` |
| `--info` | `#8FDCFF` | `#075C87` |

Reserve `--contrast` para uma ação prioritária ou um destaque pontual e sempre com `--contrast-foreground`. O componente de seleção de realce controla `data-accent="sky"`, `"peach"` ou `"lime"` no elemento `html`. `--accent` é reservado para superfícies selecionadas e não depende da cor de realce.

## Tema e inicialização

`html[data-theme="dark"]` aplica escuro, `html[data-theme="light"]` aplica claro e A opção Sistema acompanha `prefers-color-scheme` e escreve o tema resolvido no documento. Sem atributo, a página usa o tema escuro. O shell deve ler a preferência persistida e definir o atributo antes da primeira pintura, sincronizando as classes `dark:` com o tema efetivamente resolvido. `data-accent` também deve ser aplicado ao `html`. Compatibilidade SSR requer que a seleção inicial seja fornecida no documento ou que a preferência seja aplicada por script síncrono no cabeçalho antes do conteúdo.

## Escala e composição

Use espaçamentos Tailwind em múltiplos de quatro, de `1` (4 px) até `16` (64 px). Áreas de conteúdo usam margens laterais de 16 px no celular, 24 px no tablet e 32–48 px no desktop, com largura máxima de consulta de 1440 px. `--space-page` e `--content-max` são referências para shell e contêineres. Controls e inputs adotam no mínimo 44 px em dispositivos de toque. Inputs têm radius de 10–12 px, botões 10–12 px, cards 16–20 px e painéis 20–24 px. O raio base `--radius` é 16 px e os tokens `--radius-*` são calculados a partir dele.

Hierarquia tipográfica usa Geist em 400 para texto, 500 para dados relevantes, 600 para controles e títulos de seção e 700 para títulos principais. Escala sugerida: corpo e tabelas 16 px e 14–16 px respectivamente, metadados 12–13 px, título de seção 18–20 px, título de página 28–32 px no desktop e 24–28 px no celular. Valores monetários usam `tabular-nums`, alinhamento à direita em listas e preservam precisão e sinal.

Cards são superfícies planas e delimitadas pela hierarquia, sem sombra uniforme. Use divisores apenas para agrupar dados, uma ação principal por contexto e foco visível. Receitas e gastos sempre têm sinal ou rótulo além da cor. Mensagens e erros ficam junto ao campo correspondente.

## Gráficos e movimento

O destaque de saldo usa `--hero-start`, `--hero-end`, `--hero-text` e `--hero-muted` nos dois temas. Gráficos usam a sequência `--chart-1` a `--chart-5`, com nomes Tailwind `text-chart-1` e `bg-chart-1` quando adequado. Legendas identificam cada série por nome e cor. Tooltips leem `--popover`, `--popover-foreground` e `--border`. Não codifique valores hexadecimais em páginas.

Use `--motion-fast` (120 ms), `--motion-base` (180 ms) e `--motion-panel` (240 ms), com `--ease-enter` e `--ease-exit`. Movimentos confirmam a ação do usuário. A regra global `prefers-reduced-motion` reduz animações e transições.

## Uso e acessibilidade

- Prefira tokens semânticos a cores ou superfícies específicas do tema.
- Não use apenas verde e vermelho para distinguir receitas e gastos.
- Forneça nomes acessíveis para controles de ícone e estados de loading, vazio e erro.
- Preserve navegação por teclado, foco visível, contraste AA e áreas de toque.
- Oculte valores por apresentação centralizada; não aplique filtro ou blur a dados acessíveis.
- Em telas pequenas, reorganize tabelas em itens que mantenham as ações disponíveis.

## Verificação

Capture telas sintéticas em tema claro e escuro nas larguras 320, 390, 768, 1024, 1440 e 1920 px. Inspecione foco de teclado, zoom de 200%, movimento reduzido, overflow e valores monetários extensos. Validações automatizadas executadas pelo agente principal são registradas em `04-progresso.md` e `05-validacao.md`.

## Marca

O logotipo fornecido em `Financeiro-marca.zip` aparece no login e na navegação. Use o componente `Marca` para selecionar a versão clara ou escura conforme o tema ativo. Os SVGs ficam em `apps/web/public/marca/`. O favicon usa o desenho original e os ícones instaláveis usam o símbolo sobre o fundo do tema inicial. O ícone maskable reserva margem para as máscaras do sistema.
