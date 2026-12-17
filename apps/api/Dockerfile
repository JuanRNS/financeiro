# Contexto de build: raiz do repositório (enxerga bun.lock e packages/shared).
# O Prisma CLI roda no Node (usa process.loadEnvFile); o Bun entra só para instalar e empacotar.
FROM node:24.16.0-bookworm-slim AS build
COPY --from=oven/bun:1.4.5 /usr/local/bin/bun /usr/local/bin/bun
WORKDIR /app
COPY package.json bun.lock bunfig.toml tsconfig.base.json tsconfig.json ./
COPY packages/shared/package.json packages/shared/
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY apps/mcp/package.json apps/mcp/
RUN bun install --frozen-lockfile
COPY packages/shared packages/shared
COPY apps/api apps/api
WORKDIR /app/apps/api
# O prisma.config.ts carrega o .env da raiz e exige DATABASE_URL; o generate não conecta, então basta um valor
# fictício. No container as variáveis reais vêm do compose.
# Empacotado, o grammY quebra no Node (o bundler renomeia a classe AbortSignal do shim e o node-fetch recusa o signal):
# o build o mantém externo e a checagem abaixo falha se o node-fetch voltar para o bundle.
RUN touch /app/.env \
  && DATABASE_URL=postgresql://build:build@localhost:5432/build bun run db:generate \
  && bun run build \
  && if grep -q "Expected signal to be an instanceof AbortSignal" dist/main.js; then echo "node-fetch do grammY entrou no bundle: mantenha --external grammy" >&2; exit 1; fi

FROM node:24.16.0-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends openssl && rm -rf /var/lib/apt/lists/*
ENV NODE_ENV=production
WORKDIR /app
COPY --from=build --chown=node:node /app /app
USER node
WORKDIR /app/apps/api
EXPOSE 3001
# O seed é idempotente e empacotado como o main (a imagem final não tem Bun); só lê DATABASE_URL do ambiente.
CMD ["sh", "-c", "node_modules/.bin/prisma migrate deploy && node dist/seed.js && exec node dist/main.js"]
