import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { parseEnv } from "node:util";
import type { PrismaService } from "../src/common/prisma.service";

const RAIZ_API = resolve(import.meta.dirname, "..");
const BANCO_DE_TESTE = "financeiro_test";

function urlDoBancoDeTeste(): string {
  // O Bun só carrega o .env do diretório atual; rodando de apps/api, lê o da raiz.
  const base = process.env.DATABASE_URL ?? parseEnv(readFileSync(resolve(RAIZ_API, "../../.env"), "utf8")).DATABASE_URL;
  if (!base) throw new Error("DATABASE_URL não definida: o banco de teste é derivado dela");
  const url = new URL(base);
  url.pathname = `/${BANCO_DE_TESTE}`;
  return url.toString();
}

// Ao importar este helper, todo PrismaService criado nos testes aponta para o banco de teste.
process.env.DATABASE_URL = urlDoBancoDeTeste();

let migracao: Promise<void> | undefined;

async function aplicarMigrations(): Promise<void> {
  const processo = Bun.spawn([process.execPath, "run", "db:deploy"], {
    cwd: RAIZ_API,
    env: { ...process.env },
    stdout: "pipe",
    stderr: "pipe",
  });
  if ((await processo.exited) !== 0) {
    const saida = `${await new Response(processo.stdout).text()}${await new Response(processo.stderr).text()}`;
    throw new Error(`prisma migrate deploy falhou no banco de teste:\n${saida}`);
  }
}

/** O `migrate deploy` passa do timeout padrão de 5 s do bun test; use no `beforeAll` que chama `prepararBanco`. */
export const TEMPO_PREPARO_MS = 60_000;

/** Aplica as migrations no banco de teste uma única vez por execução do `bun test`. */
export function prepararBanco(): Promise<void> {
  migracao ??= aplicarMigrations();
  return migracao;
}

/** Esvazia todas as tabelas; recusa rodar fora do banco de teste. */
export async function limparBanco(prisma: PrismaService): Promise<void> {
  const [banco] = await prisma.$queryRaw<{ nome: string }[]>`SELECT current_database() AS nome`;
  if (banco?.nome !== BANCO_DE_TESTE) throw new Error(`limparBanco recusado: banco atual é "${banco?.nome}"`);
  const tabelas = await prisma.$queryRaw<{ tablename: string }[]>`
    SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'`;
  await prisma.$executeRawUnsafe(`TRUNCATE TABLE ${tabelas.map((t) => `"${t.tablename}"`).join(", ")} CASCADE`);
}

/** Cria o único usuário do MVP e devolve o id. */
export async function criarUsuario(prisma: PrismaService): Promise<string> {
  const usuario = await prisma.user.create({ data: { nome: "Juan" } });
  return usuario.id;
}
