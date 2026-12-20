# Inventário inicial

Auditoria de 19/12/2026. Base local `2642485`, inicialmente em `main` com dois commits atrás de `origin/main`, alterações locais em frontend, API, Docker e documentação e pastas não rastreadas. Branch dedicada baseada na árvore local. Nenhum pull foi aplicado. O protótipo respondeu HTTP 401 sem sessão. O vault MAC-JUAN foi identificado e suas notas disponíveis não traziam material de UI ou animação do Financeiro. O Next gerou `apps/web/AGENTS.md` ao iniciar o servidor.

## Arquitetura

Bun e `bun.lock` gerenciam `apps/web`, `apps/api`, `apps/mcp` e `packages/shared`. Web usa Next 16 App Router, React 19, TypeScript, Tailwind 4 em `globals.css`, Geist, Radix/shadcn, Lucide, Recharts e Serwist. Tema anterior seguia o sistema via CSS. API NestJS, Prisma/PostgreSQL, Pluggy e serviço MCP ficam fora do escopo.

Shell autenticado em `app/auth-shell.tsx`, cache TanStack Query em `providers.tsx`, consultas compartilhadas em `lib/consultas.ts` e fluxo de sessão em `lib/api.ts`. Competência usa URL nas telas que já suportam esse estado. Controles e filtros locais usam estado React. Notificações têm persistência própria. UI compartilhada em `components/ui` e componentes de cabeçalho, moeda, status, estados, mês, campos e confirmação em `components`.

| Rotas | Domínio |
|---|---|
| /, /login | Painel, sessão e MFA |
| /lancamentos, /receitas | Movimentos e receitas previstas |
| /faturas, /faturas/[id], /compras, /parcelamentos | Cartões, pagamento, compras e parcelas |
| /emprestimos, /recorrencias | Contratos e recorrências |
| /contas, /contas/[id]/extrato, /categorias | Contas, cartões, extrato e categorias |
| /pluggy, /pluggy/faturas, /contas/conexoes, /faturas/pluggy | Integração, faturas importadas e aliases |
| /mcp | Configuração do MCP |
| /api/[...path], /serwist/[path], /manifest.webmanifest | Infraestrutura web |

Fluxos críticos incluem cálculo e troca de competência, mutações financeiras, sessão/MFA, notificações, sincronização/consentimento e consulta MCP. Testes existentes usam Bun para formatação, recorrências, ciclo, notificações, proxy, regras compartilhadas e MCP. Suítes de API com banco invocam migrations e truncamento no banco de teste e ficam fora da execução local desta missão. Baseline de lint/tipagem e build web aprovados. Suítes sem banco de web, shared e MCP passaram com 86 testes.

A suíte adicional de API sem banco passou com 72 testes. Capturas iniciais sintéticas do painel e login feitas a 390 e 1440 px em Chromium, com um servidor web local e interceptação de API.
