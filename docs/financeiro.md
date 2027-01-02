# Sistema Financeiro Familiar

Sistema de controle financeiro de uso familiar: gastos, receitas fixas e variáveis, compras parceladas, recorrências e faturas de cartão. Lançamentos entram por um **bot do Telegram** (texto livre interpretado pela API do Claude) e por uma **web app PWA**. Integração com a **Pluggy** (Open Finance) vem depois do MVP.

Responda e escreva comentários, mensagens de commit e textos de interface em **português**.

## Estado atual

- Fase em andamento: **Fase 0 → Fase 1 (MVP)**.
- MVP com **um único usuário**, sem login. Multiusuário só na Fase 4.
- Roda **localmente** na máquina do dono (Docker Compose). Nada de webhooks públicos.

## Stack

| Camada | Tecnologia |
| --- | --- |
| Monorepo | pnpm workspaces (ou Turborepo) |
| Back-end | NestJS + TypeScript (`apps/api`) |
| Front-end | Next.js (App Router) + React, PWA (`apps/web`) |
| Compartilhado | Tipos e schemas Zod (`packages/shared`) |
| Banco | PostgreSQL (Docker) |
| ORM | **Prisma** (`prisma migrate`) |
| Bot | grammY (ou Telegraf) como módulo do NestJS, **long polling** |
| IA | API do Claude com tool use, modelo da linha Haiku para interpretar mensagens |
| Jobs | `@nestjs/schedule` |
| Front | TanStack Query, shadcn/ui, Recharts, Serwist (service worker) |

## Estrutura esperada

```
apps/
  api/        # NestJS: módulos por domínio
    src/modules/
      accounts/        # contas e cartões
      categories/
      transactions/    # lançamentos, fatura, mês de competência
      installments/    # compras parceladas
      recurrences/
      incomes/         # receitas futuras
      budgets/
      groups/
      bot/             # Telegram + Claude
      pluggy/          # fase 3
  web/        # Next.js PWA
packages/
  shared/     # tipos, enums, schemas Zod
docker-compose.yml
```

## Variáveis de ambiente

```
DATABASE_URL=
TELEGRAM_BOT_TOKEN=
TELEGRAM_ALLOWED_CHAT_ID=   # MVP: único chat autorizado
ANTHROPIC_API_KEY=
API_STATIC_KEY=             # MVP: chave fixa entre web e API
# Fase 3
PLUGGY_CLIENT_ID=
PLUGGY_CLIENT_SECRET=
```

Nunca commitar `.env`. Manter `.env.example` atualizado.

## Modelo de dados

Regra central: **todo lançamento efetivo ou previsto é uma linha em `transactions`**, inclusive cada parcela e cada ocorrência de recorrência, com seu próprio mês de competência. Parcelamentos e recorrências são tabelas-mãe que geram essas linhas.

- Valores **sempre em centavos (inteiro)**. Nunca `float` para dinheiro.
- Um gasto de grupo pertence a quem pagou (`user_id`) e recebe `group_id`. Não duplicar linhas.

| Tabela | Campos principais |
| --- | --- |
| `users` | id, nome, email, telegram_chat_id |
| `accounts` | id, user_id, nome, tipo (`corrente`, `cartao`, `dinheiro`, `vr_va`), saldo_inicial, ativo |
| `credit_cards` | account_id, dia_fechamento, dia_vencimento, limite |
| `invoices` | id, account_id, mes_referencia, data_fechamento, data_vencimento, status (`aberta`, `fechada`, `paga`) |
| `categories` | id, user_id, nome, tipo (`gasto`, `receita`), cor, icone — sem subcategorias |
| `transactions` | id, user_id, account_id, category_id, group_id?, invoice_id?, installment_purchase_id?, recurrence_id?, parcela_numero?, tipo (`gasto`, `receita`, `transferencia`), valor_centavos, descricao, data_compra, mes_competencia, status (`prevista`, `confirmada`, `cancelada`), origem (`bot`, `web`, `pluggy`), external_id? |
| `installment_purchases` | id, user_id, account_id, valor_total_centavos, qtd_parcelas, data_compra, status (`ativa`, `quitada`, `cancelada`) |
| `recurrences` | id, user_id, account_id, category_id, group_id?, valor_centavos, dia_do_mes, inicio, fim?, status (`ativa`, `cancelada`) |
| `budgets` | id, user_id, category_id, valor_limite_centavos, alerta_percentual (padrão 80) |
| `groups` / `group_members` | grupo com 2+ membros; um usuário pode estar em vários |
| `attachments` | id, transaction_id?, tipo, caminho_arquivo, texto_extraido |
| `bot_messages` | id, user_id, mensagem_original, json_interpretado, status (`aguardando`, `confirmada`, `descartada`) |
| `pluggy_items`, `reconciliation_matches` | fase 3 |

## Regras de negócio (testar todas)

### Cartão e fatura
- Compra **até o dia de fechamento** entra na fatura atual; **depois do fechamento**, na seguinte.
- `mes_competencia` de gasto no cartão = **mês de vencimento da fatura**. Débito, Pix e dinheiro = mês da compra.
- Fatura é criada sob demanda ao lançar uma compra (busca ou cria).
- Pagamento de fatura = **transferência** da conta corrente para o cartão, não gasto.

### Parcelamento
- Entrada: valor total + número de parcelas. Sem juros.
- Divisão em centavos: `floor(total / n)`; a diferença vai na **primeira** parcela. Ex.: 10000 em 3x → 3334, 3333, 3333.
- Uma parcela por fatura consecutiva.
- **Antecipar**: parcelas escolhidas passam para a fatura atual, sem desconto.
- **Cancelar**: parcelas futuras viram `cancelada`; parcelas em fatura fechada permanecem.

### Recorrências
- Valem até serem canceladas. Job diário gera a transação quando chega o dia.
- Mudança de valor vale dali em diante; histórico não muda.

### Receitas
- Manuais. Fixas via recorrência; variáveis avulsas.
- Futuras ficam `prevista` e passam a `confirmada` quando o usuário marca o recebimento.

### Orçamento
- Limite mensal por categoria. Ao salvar gasto, recalcular o total do mês e avisar no Telegram ao cruzar 80% e 100%.

### Grupos
- Gasto vai para o grupo quando a mensagem cita o nome do grupo.
- Membros veem **só os gastos compartilhados**, nunca os individuais dos outros.
- Por enquanto mostra **valor cheio**, sem divisão nem acerto de contas.

## Bot do Telegram

Fluxo:
1. Recebe texto, foto (comprovante) ou áudio (transcrever antes; serviço a definir).
2. Chama o Claude com tool use, passando contas, categorias e grupos do usuário no contexto.
3. Salva rascunho em `bot_messages` (`aguardando`).
4. Responde com resumo + botões inline **Confirmar / Editar / Cancelar**.
5. Só grava a transação após **Confirmar**.
6. Campo obrigatório faltando (valor, conta) → pergunta antes do resumo.
7. Conta ou categoria desconhecida → pergunta; **nunca cadastra automaticamente**.

JSON esperado do Claude (validar com Zod):

```json
{
  "tipo": "gasto",
  "valor_total": 360.00,
  "descricao": "Mercado",
  "categoria": "Alimentação",
  "conta": "Nubank",
  "forma": "parcelado",
  "parcelas": 3,
  "recorrente": false,
  "grupo": "Casa",
  "data": "2026-10-18",
  "confianca": 0.92,
  "campos_faltando": []
}
```

`forma`: `a_vista` | `parcelado` | `recorrente`. Sem data na mensagem = hoje (fuso America/Sao_Paulo).

Comandos: `/resumo`, `/fatura`, `/desfazer`, `/recorrentes`, `/sync` (fase 3).
Perguntas livres ("quanto gastei este mês?"): o Claude só identifica a intenção; **os valores vêm sempre do banco**, nunca calculados pelo modelo.

Avisos: fatura vencendo em 3 dias, orçamento 80%/100%, resumo semanal no domingo à noite.

Segurança do MVP: ignorar qualquer `chat_id` diferente de `TELEGRAM_ALLOWED_CHAT_ID`.

## Web (PWA)

Telas: painel do mês, lançamentos, contas e cartões, faturas, parcelamentos, recorrências, receitas futuras, categorias e orçamentos, grupos, pendências do bot, bancos conectados (fase 3).

O painel do mês reúne o fluxo por competência e a disponibilidade de caixa. O saldo bancário e os compromissos em aberto alimentam a projeção contínua. [Projeção de caixa](projecao-financeira.md)

## Pluggy (Fase 3 — não implementar antes)

- Uso pessoal via **Meu Pluggy**: cada pessoa conecta os bancos em meu.pluggy.ai e cria a própria aplicação no dashboard.pluggy.ai.
- Itens Meu Pluggy atualizam sozinhos a cada 24h e não aceitam atualização manual. "Sync sob demanda" = buscar o que a Pluggy já tem.
- A API não lista itens Meu Pluggy: guardar os item ids no sistema.
- `POST /auth` → API key válida por 2h (cachear e renovar).
- `GET /accounts?itemId=` e `GET /transactions?accountId=` desde a última sync.
- Staging com `external_id` para não importar duas vezes.
- Sinal: em cartão, valor positivo = compra; em conta corrente, positivo = entrada. Pagamento de fatura e transferências próprias = `transferencia`.
- Credenciais criptografadas por usuário.

Conciliação com lançamentos manuais:

| Critério | Peso |
| --- | --- |
| Mesma conta | obrigatório |
| Valor igual (parcela: valor da parcela) | 50 |
| Data a até 3 dias | 30 (decrescente) |
| Descrição parecida | 20 |

- Score ≥ 85 e um candidato → concilia automaticamente.
- 50–84 ou vários candidatos → pendência; bot pergunta com botões.
- Sem candidato → novo gasto individual.
- Rejeição fica gravada para não sugerir de novo.

## Fases

### Fase 0 — Fundação
- [ ] Monorepo com `apps/api`, `apps/web`, `packages/shared`
- [ ] PostgreSQL via Docker Compose; Prisma com migrations
- [ ] Seed: usuário único, contas e categorias iniciais
- [ ] `.env.example`
- [ ] Backup diário com `pg_dump`

### Fase 1 — MVP
- [ ] CRUD de contas, cartões e categorias
- [ ] Gasto e receita à vista com cálculo de fatura e competência
- [ ] Parcelamento: gerar, antecipar, cancelar
- [ ] Recorrências com job diário
- [ ] Receitas futuras
- [ ] Bot: texto → Claude → confirmação → salvar
- [ ] Bot: `/resumo`, `/fatura`, `/desfazer`, `/recorrentes`
- [ ] Web: painel, lançamentos, faturas, parcelamentos, recorrências
- [ ] PWA instalável
- [ ] Testes de fatura e parcelas

### Fase 2 — Enriquecimento
- [ ] Orçamento com alertas
- [ ] Foto de comprovante e QR code de NFC-e
- [ ] Áudio com transcrição
- [ ] Perguntas livres no bot
- [ ] Avisos de fatura e resumo semanal
- [ ] Grupos e painel do grupo

### Fase 3 — Pluggy
- [ ] Configurar Meu Pluggy e testar com dados reais
- [ ] Credenciais e item ids por usuário
- [ ] Sync sob demanda com staging
- [ ] Conciliação e pendências
- [ ] Regras de categorização

### Fase 4 — Multiusuário
- [ ] Login na web
- [ ] Vínculo do Telegram por código
- [ ] Permissões e isolamento por usuário
- [ ] Divisão de valores e acerto de contas
- [ ] Hospedagem fora da máquina local

## Pontos em aberto (perguntar antes de decidir)

- Recorrências futuras: gravar como `prevista` ou só projetar na tela?
- Serviço de transcrição de áudio.
- NFC-e: buscar itens na Sefaz ou só extrair valor e loja da foto?
- Categorias no painel do grupo: por nome ou categorias do grupo?

## Convenções

- TypeScript estrito; validação de entrada com Zod (compartilhada em `packages/shared`).
- Datas no fuso **America/Sao_Paulo**; `mes_competencia` no formato `YYYY-MM`.
- Regras de fatura, parcelas e recorrência ficam em serviços puros e testáveis (Jest/Vitest), sem acesso direto ao banco.
- Toda operação que gera várias linhas (parcelas, antecipação, cancelamento) roda em **transação** do banco.
- Não implementar itens de fases futuras sem pedido explícito.
