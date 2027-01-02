# MCP Financeiro — piloto de leitura

O container `mcp` é independente da interface web e não acessa o PostgreSQL. Ele chama somente a rota GET `/api/integracoes/mcp/:consulta` na rede privada do Compose. O backend usa os serviços existentes com a identidade explícita do proprietário. Não há sincronização de extratos, importação de compras, alterações de lançamentos ou pagamentos neste piloto.

## Ferramentas

- `consultar_resumo_mensal`: receitas e gastos por competência, com caixa realizado e projeção contínua. `saldoProjetadoCentavos` recebe o saldo final de caixa e pode ser nulo se faltar referência confiável.
- `consultar_saldos`: saldos locais confirmados, limites contratados de cartões.
- `consultar_faturas`: sem mês, faturas a pagar; com mês, faturas da competência.
- `detalhar_fatura`: itens de uma fatura interna pelo id devolvido na listagem.
- `consultar_faturas_bancarias`: faturas oficiais da Pluggy já persistidas, com a situação e a origem da confirmação do pagamento quando disponível. A consulta é de leitura.
- `consultar_gastos_por_categoria`: totais por categoria (previstos e confirmados).

As consultas retornam valores inteiros em centavos de real, fonte e instante da consulta. Listas têm até 50 itens e informam truncamento; não use uma lista truncada como total. Faturas internas e oficiais não devem ser somadas. Saldo local não é saldo bancário em tempo real.

## Configuração local

1. Consulte o id do proprietário existente, com MFA configurado, usando a conexão já administrada por você:

   ```sh
   docker compose exec db psql -U financeiro -d financeiro -c 'SELECT id, nome FROM users;'
   ```

2. No `.env` da VPS ou do desenvolvimento, configure `MCP_OWNER_USER_ID` com esse id. Gere **duas** chaves independentes com `openssl rand -hex 32`. Configure-as em `MCP_INTERNAL_KEY` (MCP → API) e `MCP_ACCESS_TOKEN` (cliente → MCP). A chave interna não pode ser a `API_STATIC_KEY`. Não copie valores reais para prompts, repositórios ou logs.

3. Suba o perfil opcional após reconstruir a API (não é necessário alterar a configuração web):

   ```sh
   docker compose --profile mcp up -d --build api mcp
   ```

   O servidor local está em `http://127.0.0.1:3002/mcp`. Uma consulta sem token deve retornar HTTP 401; um cliente MCP Streamable HTTP deve anunciar as seis ferramentas após autenticação por `Authorization: Bearer …`. `GET /health` indica apenas que o processo MCP está disponível.

## Implantação na VPS

A CI publica `financeiro-mcp` no GHCR, junto às imagens da API e da web. No Compose de VPS, depois de atualizar a imagem e preencher as três variáveis:

```sh
docker compose -f docker-compose.vps.yml --profile mcp pull api mcp
docker compose -f docker-compose.vps.yml --profile mcp up -d api mcp
```

O MCP não publica porta no host na VPS. Somente quando a autenticação do cliente estiver confirmada, aponte um hostname HTTPS dedicado no Cloudflare Tunnel para `http://financeiro-mcp:3002`, sem expor a API ou o banco. Configure `MCP_ALLOWED_ORIGINS` apenas se necessário, com origens HTTPS explícitas; requisições com Origin desconhecida são recusadas.

## Tela de conexão

No Financeiro, abra **MCP** para copiar a URL, ver um exemplo de configuração e consultar a lista de ferramentas. Em VPS, defina `MCP_PUBLIC_URL` com a URL HTTPS do servidor, incluindo `/mcp`, e recrie o serviço web para aplicar a variável. Em localhost, a tela oferece o endereço padrão da porta 3002. Distribua o token de acesso pelo canal de credenciais habitual e configure-o no cliente.

## Muse / autorização

O piloto usa **Bearer estático revogável**, não OAuth. Valide primeiro se o Muse da sua conta permite o cabeçalho Authorization em um conector personalizado; se exigir OAuth, configure um provedor de autorização compatível e implemente discovery/verificação de tokens antes de expor dados reais. Não use token na URL, não desative a autenticação e não use a chave de sessão web.

O transporte é Streamable HTTP sem sessão/SSE, respondendo em JSON. O servidor exige o token em todas as requisições do protocolo, limita o corpo a 16 KiB, aplica limite de 60 requisições por minuto e quatro simultâneas, e registra nome da ferramenta, resultado e duração das consultas. Para recusas HTTP 401 e 403, o log registra status, motivo, origem HTTP e identificador Cloudflare quando disponível, sem registrar credenciais ou dados financeiros. O token externo nunca é encaminhado à API, e a chave interna nunca é enviada ao cliente. A revogação exige substituir o token e reiniciar o MCP; remover o dono/chave interna da API e reiniciá-la encerra o acesso da integração.

## Validar

```sh
bun test apps/mcp/src/server.test.ts apps/api/src/common/current-user.test.ts
bun run typecheck
# Com o PostgreSQL de teste (financeiro_test) disponível:
bun test apps/api/test/api.e2e.test.ts
```

O teste de integração usa dados sintéticos. A conexão real com Muse e WhatsApp e o teste de autenticação do cliente são etapas de homologação; não estão implícitos na publicação da imagem.
