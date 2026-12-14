import type { PrismaService } from "./prisma.service";

/** MVP: o dono é o único usuário, criado pelo seed. */
export async function usuarioAtualId(prisma: PrismaService): Promise<string> {
  const usuario = await prisma.user.findFirst({ select: { id: true }, orderBy: { createdAt: "asc" } });
  if (!usuario) throw new Error("nenhum usuário cadastrado: rode o seed (bun run db:seed)");
  return usuario.id;
}
