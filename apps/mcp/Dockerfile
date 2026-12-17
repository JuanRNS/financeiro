FROM oven/bun:1.4.5 AS build
WORKDIR /app
COPY package.json bun.lock bunfig.toml tsconfig.base.json tsconfig.json ./
COPY packages/shared/package.json packages/shared/
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY apps/mcp/package.json apps/mcp/
RUN bun install --frozen-lockfile
COPY packages/shared packages/shared
COPY apps/mcp apps/mcp
RUN bun run --cwd apps/mcp typecheck && bun build apps/mcp/src/main.ts --target=bun --outfile=/mcp.js

FROM oven/bun:1.4.5-slim
WORKDIR /app
COPY --from=build --chown=bun:bun /mcp.js ./mcp.js
USER bun
ENV NODE_ENV=production
EXPOSE 3002
CMD ["bun", "mcp.js"]
