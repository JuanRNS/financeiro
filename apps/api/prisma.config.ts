import { resolve } from "node:path";
import { defineConfig, env } from "prisma/config";

// O Prisma 7 não carrega .env sozinho; o arquivo fica na raiz do monorepo.
process.loadEnvFile(resolve(import.meta.dirname, "../../.env"));

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
    seed: "bun prisma/seed.ts",
  },
  datasource: {
    url: env("DATABASE_URL"),
  },
});
