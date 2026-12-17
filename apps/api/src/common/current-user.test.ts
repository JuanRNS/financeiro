import { expect, test } from "bun:test";
import { comUsuarioDaIntegracao, usuarioAtualId } from "./current-user";
import type { PrismaService } from "./prisma.service";

test("identidade da integração é isolada entre chamadas e não substitui o usuário comum", async () => {
  const prisma = { user: { findFirst: async () => ({ id: "primeiro" }) } } as unknown as PrismaService;
  const respostas = await Promise.all([
    comUsuarioDaIntegracao("a", async () => { await Promise.resolve(); return usuarioAtualId(prisma); }),
    comUsuarioDaIntegracao("b", async () => { await Promise.resolve(); return usuarioAtualId(prisma); }),
    usuarioAtualId(prisma),
  ]);
  expect(respostas).toEqual(["a", "b", "primeiro"]);
  expect(await usuarioAtualId(prisma)).toBe("primeiro");
});
