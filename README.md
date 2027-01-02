# Financeiro

Sistema de controle financeiro familiar que roda na sua própria máquina, com Docker. Os lançamentos entram por um bot do Telegram (você escreve em texto livre e o Claude interpreta) ou pela web, e o sistema calcula faturas de cartão, parcelas, recorrências e o saldo projetado do mês.

**Pronto (Fases 0 e 1):** banco PostgreSQL com backup diário, contas, cartões e categorias, gastos e receitas, faturas com competência, parcelamentos, recorrências, receitas futuras, bot do Telegram e web instalável (PWA).

**Depois:**

- Fase 2: orçamento com alertas, foto de comprovante, áudio, perguntas livres no bot, avisos de fatura, resumo semanal e grupos.
- Fase 3: integração com bancos via Pluggy (Open Finance).
- Fase 4: multiusuário e hospedagem fora da sua máquina.

## Pré-requisitos

- Docker Desktop **aberto** (o Compose vem junto).
- Bun, só se for mexer no código (veja [Desenvolvimento](#desenvolvimento)).

Os comandos abaixo rodam na pasta do projeto, no Git Bash ou no PowerShell.

## Primeira instalação

### 1. Criar o `.env`

```bash
cp .env.example .env
```

Preencha as variáveis. **Nunca compartilhe nem versione o `.env`.**

| Variável | O que é | Como obter |
| --- | --- | --- |
| `API_STATIC_KEY` | Chave secreta entre a web e a API. Obrigatória. | Gere uma sequência longa e aleatória. Git Bash: `openssl rand -hex 32`. PowerShell: `$b = New-Object byte[] 32; [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($b); -join ($b \| ForEach-Object { $_.ToString('x2') })` |
| `SESSION_SECRET` | Assina os cookies e protege o segredo TOTP no banco. Obrigatória, com 32 caracteres ou mais; guarde-a com o backup do banco. | `openssl rand -hex 32` |
| `BOOTSTRAP_TOKEN` | Autoriza o cadastro inicial uma única vez. | `openssl rand -hex 32` |
| `TELEGRAM_BOT_TOKEN` | Token do seu bot. | No Telegram, converse com o **@BotFather**, envie `/newbot`, escolha nome e usuário; ele devolve o token. |
| `TELEGRAM_ALLOWED_CHAT_ID` | Um ou mais chats separados por vírgula (ex.: `111,222`) que o bot obedece. Qualquer outro é ignorado sem resposta, com aviso no log. | Mande qualquer mensagem ao seu bot, abra `https://api.telegram.org/bot<TOKEN>/getUpdates` no navegador (troque `<TOKEN>` pelo token) e copie o número em `"chat":{"id":...}`. |
| `IA_PROVEDOR` | Qual IA interpreta as mensagens do bot: `gemini` (Google, recomendado), `anthropic` (Claude, o padrão quando vazio) ou `ollama` (IA local, sem internet). | Use `gemini` se a conta da Anthropic não tiver crédito e para não ocupar o processador. Use `ollama` só quando quiser funcionar sem internet (veja "IA local (Ollama)" abaixo). |
| `GEMINI_API_KEY` | Chave da API do Gemini, usada com `IA_PROVEDOR=gemini`. | Crie em aistudio.google.com, em **Get API key**. |
| `GEMINI_MODELO` | Opcional. Vazio: `gemini-3.5-flash-lite`. | Deixe vazio. |
| `ANTHROPIC_API_KEY` | Chave da API do Claude, usada com `IA_PROVEDOR=anthropic`. | Crie em console.anthropic.com. |
| `OLLAMA_URL`, `OLLAMA_MODELO` | Opcionais, para `IA_PROVEDOR=ollama`. Vazios: `http://host.docker.internal:11434` e `qwen3:8b`. | Deixe vazios com Docker. Fora do Docker, use `OLLAMA_URL=http://127.0.0.1:11434`. |
| `WEB_HOSTS_PERMITIDOS` | Opcional. Hosts extras aceitos pela web (`host:porta`, separados por vírgula). | Deixe vazio para usar só `localhost` e `127.0.0.1`. |
| `DATABASE_URL`, `API_URL` | Só para desenvolvimento local fora do Docker. | Com Docker, deixe como está: o Compose define os valores certos. |

Sem token do Telegram a API sobe sem o bot. Sem a chave da IA escolhida (`GEMINI_API_KEY` com `gemini`; `ANTHROPIC_API_KEY` com `anthropic` ou vazio), o bot responde "Interpretação indisponível". Com o Gemini, cada mensagem leva cerca de 1 s.

#### IA local (Ollama)

1. Instale o Ollama em ollama.com/download e deixe-o aberto.
2. Baixe o modelo: `ollama pull qwen3:8b` (cerca de 5 GB).
3. No `.env`, coloque `IA_PROVEDOR=ollama` e rode `docker compose up -d`.

Sem placa de vídeo, cada mensagem leva **cerca de 30 s** (a primeira, mais, enquanto o modelo carrega); o bot mostra "digitando..." enquanto isso. O modelo local erra mais que o Claude e o Gemini: confira o resumo antes de **Confirmar**.

### 2. Subir tudo

```bash
docker compose up -d --build
```

A primeira vez demora (baixa imagens e compila; o build da web precisa de internet). Depois abra **http://localhost:3100**.

### 3. Cadastrar o primeiro acesso

Com a API ligada e `BOOTSTRAP_TOKEN` definido no `.env`, faça uma única requisição ao endpoint inicial (substitua o token e os dados):

```bash
curl -X POST http://127.0.0.1:3001/api/auth/bootstrap \
  -H 'Content-Type: application/json' \
  -H 'x-bootstrap-token: SEU_BOOTSTRAP_TOKEN' \
  -d '{"nome":"Seu nome","email":"voce@exemplo.com","senha":"uma-senha-longa-e-unica"}'
```

O endpoint completa o usuário criado pelo seed e passa a responder 404 após o cadastro. Remova `BOOTSTRAP_TOKEN` do `.env` e reinicie a API. Entre em **http://localhost:3100/login** com email e senha. No primeiro acesso, escaneie o QR code no aplicativo autenticador e confirme o código de seis dígitos. Nos próximos acessos, o código será exigido após a senha.

Na subida, a API aplica as migrações do banco e roda um **seed automático** (repetir é seguro): um usuário (Juan), as contas **Conta Corrente**, **Nubank** (cartão: fecha dia 3, vence dia 10, limite R$ 5.000,00) e **Dinheiro**, e categorias comuns de gasto e de receita.

Nada disso é definitivo: na tela **Contas** você ajusta nomes, **saldo inicial** e os **dias de fechamento e vencimento** do cartão para a sua realidade; em **Categorias**, o que quiser. Mudar os dias do cartão só vale para faturas criadas dali em diante.


### Acesso opcional com Google

O botão fica visível e desabilitado até a ativação. Passe `WEB_LOGIN_GOOGLE_ATIVO=true` ao processo da web para habilitá-lo. O cadastro pela tela também começa desabilitado e pode ser habilitado com `WEB_CADASTRO_INICIAL_ATIVO=true` no processo da web durante a configuração da primeira conta.

1. No Google Cloud, crie um cliente OAuth do tipo **Aplicativo da Web** e inclua cada origem usada para acessar o Financeiro em **Origens JavaScript autorizadas**, com protocolo e porta quando houver. Exemplos locais são `http://localhost:3100` e `http://127.0.0.1:3198`. Para produção, cadastre a origem HTTPS atual. Se usar uma porta local fora da configuração padrão, acrescente também o host com essa porta à lista `WEB_HOSTS_PERMITIDOS`. O widget usa o modo popup com callback JavaScript. [Configuração do Google Identity Services](https://developers.google.com/identity/gsi/web/guides/get-google-api-clientid)
2. No `.env` da API, configure `GOOGLE_CLIENT_ID` com o ID do cliente e `GOOGLE_OWNER_SUB` com o identificador `sub` da conta Google autorizada. Obtenha esse identificador em uma sessão OpenID Connect da própria conta, pela resposta de identidade do Google. Use o identificador estável e mantenha o token de identidade fora da configuração e dos logs. [Identidade da conta no OpenID Connect](https://developers.google.com/identity/openid-connect/openid-connect#obtainuserinfo)
3. Reinicie a API para aplicar a configuração. A conta dona precisa ter concluído o cadastro inicial com e-mail, senha e autenticador. O botão oficial aparece na tela de login quando a configuração está presente. Após escolher a conta Google autorizada, informe o código do autenticador do Financeiro.

A API valida assinatura, emissor, destinatário, validade e o nonce da credencial. A entrada com Google cria somente a sessão pendente que o Financeiro já usa antes da confirmação do autenticador. O usuário continua podendo acessar com e-mail e senha. [Validação de ID tokens do Google](https://developers.google.com/identity/gsi/web/guides/verify-google-id-token)


## Uso diário

### Bot do Telegram

Escreva como falaria:

- `mercado 120 no Nubank`
- `tv 3000 em 10x no Nubank` (parcelado)
- `netflix 55,90 todo mês no Nubank` (recorrente)
- `parcela 6 de 10 de 200 no Nubank` (parcelamento em andamento: só as parcelas restantes são geradas)

O bot responde com um resumo e três botões: **Confirmar**, **Editar** (mande a correção em texto) e **Cancelar**. **Nada é gravado antes de Confirmar.** Se faltar valor ou conta, ele pergunta. Contas e categorias que não existem **nunca** são criadas sozinhas; cadastre-as na web.

Qualquer que seja a IA, o bot não grava um chute dela: pergunta a conta quando ela não aparece na mensagem (ou quando a mensagem cita outra conta, como "Nubank Maria" em vez de "Nubank") e pergunta o valor quando o número da resposta não está no texto. Em "1200 em 10x" o valor tem que ser 1200; em "10x de 300", "10 parcelas de 300" ou "parcela 6 de 10 de 200", o total (3000 ou 2000). Numa correção, o que não mudou continua valendo só se foi citado em alguma das mensagens do rascunho. Responda só com o valor ("1200") ou só com a conta ("nubank") para completar sem chamar a IA de novo.

| Comando | Faz |
| --- | --- |
| `/resumo` | Totais do mês atual |
| `/fatura` | Faturas a pagar, com total e vencimento |
| `/recorrentes` | Recorrências ativas |
| `/desfazer` | Cancela o último lançamento confirmado pelo bot neste chat |
| `/ajuda` | Lista de comandos |

Com mais de um chat autorizado, cada chat tem os próprios rascunhos, botões e `/desfazer`: a mensagem de uma pessoa não completa nem descarta o rascunho da outra. Os comandos de consulta mostram os dados de todos.

Ao atualizar de uma versão com um único chat, os rascunhos e lançamentos anteriores do bot ficam sem chat: os botões antigos respondem que o rascunho não foi encontrado e o `/desfazer` não alcança o que foi confirmado antes. Para mantê-los, troque `<CHAT_ID>` pelo chat antigo e rode uma vez:

```bash
docker compose exec db psql -U financeiro financeiro -c "UPDATE bot_messages SET chat_id = '<CHAT_ID>' WHERE chat_id IS NULL"
```

Por enquanto o bot só entende texto (foto e áudio ficam para a Fase 2) e não registra transferências: use a web.

### Web

Painel do mês (receitas, gastos, faturas a pagar, saldo projetado), **Lançamentos**, **Receitas** (futuras e recebidas), **Faturas** (itens e pagamento), **Parcelamentos** (criar, antecipar, cancelar), **Recorrências**, **Contas** e **Categorias**. A web é pensada para uso no computador, em `localhost`; no celular, use o bot.

**Instalar como app (PWA):** no Chrome ou Edge, abra http://localhost:3100 e clique no ícone de instalar na barra de endereço (ou menu, "Instalar Financeiro"). O app continua precisando do Docker rodando.

## Regras que valem saber

- **Cartão:** o gasto pertence ao mês do **vencimento** da fatura. Compra **no dia do fechamento** ainda entra na fatura atual; depois dele, na seguinte. Débito, Pix e dinheiro valem o mês da compra.
- **Parcelas:** uma por fatura, sem juros. A diferença de centavos fica na **primeira** (R$ 100,00 em 3x: 33,34 + 33,33 + 33,33).
- **Pagar fatura:** só as faturas **fechadas** ou a do **ciclo atual**; ciclos futuros não. Pagar é uma transferência da conta corrente para o cartão, não um gasto. Para desfazer, abra a fatura paga e use **Cancelar pagamento**.
- **Fatura fechada ou paga:** os lançamentos dela não podem ser editados nem cancelados. Compra retroativa entra em fatura fechada; em fatura paga, é recusada.
- **Recorrências:** geram lançamentos previstos do **mês atual e do próximo**. Mudar o valor afeta só os previstos futuros. Um job diário (00:05, horário de Brasília) fecha faturas e confirma o que já venceu; ele também roda quando a API sobe, então dias com o computador desligado são recuperados.
- **Receitas:** futuras ficam **previstas** e só viram **recebidas** quando você marca.
- **Valores aceitos:** `19,99`, `1.234,56` e `19.99`. Um valor como `1.234` (ponto, sem vírgula) é **recusado** por ambiguidade: escreva `1234` ou `1.234,00`.

## Operação

```bash
docker compose ps                  # status dos serviços
docker compose logs -f api         # logs da API e do bot (Ctrl+C sai)
docker compose logs -f backup      # logs do backup
docker compose up -d --build       # aplicar atualizações do código ou do .env
docker compose stop                # pausa tudo, mantém os dados
docker compose start               # retoma
docker compose down                # remove os containers, mantém os dados
```

Os serviços reiniciam sozinhos quando o Docker Desktop abre.

> **ATENÇÃO:** `docker compose down -v` **apaga o banco de dados** (o volume `pgdata`). Nunca use `-v` sem ter um backup recente fora desta pasta.

## Backup e restauração

### Backup

Um serviço faz um backup compactado do banco ao subir e depois a cada 24 horas, em `./backups/financeiro-AAAAMMDD.sql.gz`, e mantém os **14 mais recentes**.

Backup na hora (no Git Bash, o `MSYS_NO_PATHCONV=1` evita que o caminho seja convertido para o do Windows; no PowerShell, omita-o):

```bash
MSYS_NO_PATHCONV=1 docker compose exec backup sh /scripts/backup.sh
```

Falhas aparecem em `docker compose logs backup` (sucesso mostra `backup ok: ...`; falha, `backup falhou: ...`). Confira de vez em quando se há arquivo recente em `./backups`.

**Copie `./backups` para outro disco ou nuvem regularmente**: se a máquina ou o disco falhar, os backups locais vão junto.

### Restaurar

Restaure sempre em um banco **vazio**. Use o arquivo mais recente (ou o que preferir) no lugar de `AAAAMMDD`.

1. Pare a API e a web (o banco e o backup continuam de pé):

   ```bash
   docker compose stop api web
   ```

2. Recrie o banco vazio:

   ```bash
   docker compose exec db psql -U financeiro -d postgres -c "DROP DATABASE financeiro" -c "CREATE DATABASE financeiro"
   ```

   Se o `DROP` reclamar de conexões ativas, rode `docker compose stop backup` e tente de novo. Alternativa para recomeçar do zero: `docker compose down -v` e `docker compose up -d db`. Isso apaga **tudo**, então só faça com o arquivo de backup já em mãos.

3. Carregue o backup:

   ```bash
   gunzip -c backups/financeiro-AAAAMMDD.sql.gz | docker compose exec -T db psql -U financeiro financeiro
   ```

   No PowerShell, `gunzip` não existe: use o Git Bash para este passo.

4. Suba tudo de novo:

   ```bash
   docker compose up -d
   ```

5. Abra http://localhost:3100 e confira os dados. Lançamentos feitos depois do backup escolhido não voltam.

## Desenvolvimento

Para trabalhar na interface, consulte o [Design System](docs/ui-refactor/01-design-system.md) e os [padrões de componentes](docs/ui-refactor/02-componentes.md).

```bash
bun install
bun test              # usa o banco de teste (financeiro_test), separado do real; o db precisa estar de pé
bun run typecheck
```

O banco de teste é criado automaticamente, só na primeira vez que o volume nasce vazio. Para desenvolver fora do Docker, preencha `DATABASE_URL` e `API_URL` (`http://127.0.0.1:3001`) no `.env`.

Documentação: [docs/financeiro.md](docs/financeiro.md) (produto, regras e fases), [docs/decisions.md](docs/decisions.md) (decisões técnicas) e [o design do MVP](docs/superpowers/specs/2026-10-18-financeiro-mvp-design.md) (comportamentos decididos).

Para publicar as imagens no GHCR e preparar a VPS com Cloudflare Tunnel, veja [docs/deploy-vps.md](docs/deploy-vps.md).

## Solução de problemas

- **Porta ocupada (3100, 3001 ou 5432):** outro programa usa a porta. Feche-o ou troque a porta da esquerda em `docker-compose.yml` (ex.: `"127.0.0.1:3101:3000"`) e rode `docker compose up -d`.
- **Bot não responde:** confira `TELEGRAM_BOT_TOKEN` e `TELEGRAM_ALLOWED_CHAT_ID` no `.env` (com o chat id vazio, **tudo** é ignorado) e rode `docker compose up -d` para aplicar. Veja os avisos em `docker compose logs api`.
- **"Interpretação indisponível":** a chave da IA escolhida em `IA_PROVEDOR` (`GEMINI_API_KEY` ou `ANTHROPIC_API_KEY`) está vazia ou ausente no `.env`. Preencha e rode `docker compose up -d`.
- **"A IA não respondeu":**
  - com `IA_PROVEDOR=gemini`: a chave é inválida ou sem permissão (gere outra no AI Studio), a cota gratuita acabou (espere renovar ou ative o faturamento), o modelo não existe, não há internet ou a API está fora do ar;
  - com `anthropic`: a chave é inválida ou foi revogada (gere outra no console), falta crédito na conta, o limite de uso foi atingido, o modelo não existe, não há internet ou a API está fora do ar;
  - com `ollama`: o Ollama está fechado, sem o modelo (`ollama pull qwen3:8b`) ou demorou mais de 90 s. Se o container não alcançar o Ollama, defina a variável de ambiente `OLLAMA_HOST=0.0.0.0` no Windows e reinicie o Ollama.

  Corrija e tente de novo; o motivo aparece em `docker compose logs api`.
- **Web mostra erro 403:** o endereço usado no navegador não está na lista de hosts permitidos. Use `localhost:3100` ou `127.0.0.1:3100`, ou acrescente o endereço em `WEB_HOSTS_PERMITIDOS` e rode `docker compose up -d`.
- **Web mostra erro 500 ou 502:** `API_STATIC_KEY` vazia no `.env`, ou a API ainda subindo. Confira `docker compose ps` e `docker compose logs api`.

## Conexões e entradas bancárias do Meu Pluggy

Na página **Pluggy**, use o final do ID para distinguir vínculos do mesmo banco. **Desativar** pausa as atualizações daquele vínculo no Financeiro e preserva os dados já importados. **Reativar** volta a incluí-lo nas próximas consultas. O consentimento bancário é administrado no Meu Pluggy.

Em **Entradas bancárias**, selecione a conta de origem, a conta corrente correspondente no Financeiro e o período. Marque os créditos confirmados que correspondem a receitas e selecione uma categoria. A consulta sinaliza receitas ou transferências de mesmo valor na conta de destino com até três dias de diferença. Revise também transferências entre suas próprias contas antes de confirmar. Repetir a importação ignora entradas registradas anteriormente, inclusive se o lançamento foi cancelado.

Em **Pluggy → Configurações**, ajuste a primeira data do histórico (inclusive) e os horários automáticos de movimentos e de faturas no horário de Fortaleza. Uma lista de horários vazia pausa a agenda correspondente. Limpar a data pausa a sincronização de movimentos e mudar o corte vale para as próximas coletas, sem apagar lançamentos ou pendências anteriores. Antes do primeiro salvamento, a data vem de `PLUGGY_MOVIMENTOS_DESDE` e os horários seguem a agenda padrão. Em **Pendências da sincronização**, os movimentos sem classificação segura ficam disponíveis para consulta sem compor os totais. A agenda funciona com dados confirmados em reais. Compras de cartão só viram lançamentos quando a fatura de origem tem datas e quitação confirmadas pela Pluggy. A conciliação de pagamentos, transferências sem contraparte e outros movimentos depende dos dados que o banco fornece.

Nas pendências, **Conciliar** permite registrar uma receita, despesa ou estorno na categoria escolhida, unir as duas pontas de uma transferência ou associar um pagamento ao movimento bancário correspondente. Transferências entre contas e pagamentos de cartão ficam fora dos totais mensais de receitas e despesas. O registro de um pagamento conciliado mantém a situação da fatura.

A prévia de leitura em `GET /api/pluggy/sincronizacao/previa?inicio=2026-11-01` retorna contagens sem incluir descrições ou valores. Valide a prévia e a restauração do backup antes de substituir registros manuais. A importação e a exclusão de registros são operações distintas.

## Integração MCP (piloto de leitura)

Veja [MCP Financeiro](docs/mcp-financeiro.md) para testar o conector independente de consulta, sem acesso de escrita nem sincronização de extratos.
