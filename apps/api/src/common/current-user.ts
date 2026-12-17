import { AsyncLocalStorage } from "node:async_hooks";
import type { PrismaService } from "./prisma.service";

const identidadeIntegracao = new AsyncLocalStorage<string>();

/** Identidade já autenticada pelo guard; isolada por chamada assíncrona, inclusive serviços aninhados. */
export function comUsuarioDaIntegracao<T>(userId: string, consultar: () => T): T {
  return identidadeIntegracao.run(userId, consultar);
}

/** MVP: o dono é o único usuário, criado pelo seed. */
export async function usuarioAtualId(prisma: PrismaService): Promise<string> {
  const identidade = identidadeIntegracao.getStore();
  if (identidade) return identidade;
  const usuario = await prisma.user.findFirst({ select: { id: true }, orderBy: { createdAt: "asc" } });
  if (!usuario) throw new Error("nenhum usuário cadastrado: rode o seed (bun run db:seed)");
  return usuario.id;
}
