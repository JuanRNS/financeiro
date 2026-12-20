// Prévia de leitura para validar o histórico antes de substituir lançamentos manuais.
import { z } from "zod";
import { PrismaService } from "../src/common/prisma.service";
import { Relogio } from "../src/common/relogio";
import { PreviaSincronizacaoService } from "../src/modules/pluggy/previa-sincronizacao.service";

const inicio = z.iso.date().safeParse(process.argv[2]);
if (!inicio.success) {
  console.error("Informe a data inicial da consulta no formato AAAA-MM-DD.");
  process.exitCode = 1;
} else {
  const databaseUrl = new URL(process.env.DATABASE_URL ?? "");
  const opcoes = databaseUrl.searchParams.get("options") ?? "";
  databaseUrl.searchParams.set("options", `${opcoes} -c default_transaction_read_only=on`.trim());
  process.env.DATABASE_URL = databaseUrl.toString();
  const prisma = new PrismaService();
  try {
    const usuario = await prisma.user.findFirst({ select: { id: true }, orderBy: { createdAt: "asc" } });
    if (!usuario) throw new Error("Usuário ausente");
    const itens = new Map<string, string | null>();
    for (const id of (process.env.PLUGGY_ITEM_IDS ?? "").split(",").map((id) => id.trim().toLowerCase()).filter(Boolean)) {
      itens.set(id, null);
    }
    // Permite executar a prévia na versão anterior à migração do estado da conexão.
    const salvos = await prisma.$queryRaw<{ item_id: string; instituicao: string | null; ativa: boolean }[]>`
      SELECT item_id, instituicao, coalesce((to_jsonb(conexao)->>'ativa')::boolean, true) AS ativa
      FROM pluggy_connections AS conexao WHERE user_id = ${usuario.id} ORDER BY created_at
    `;
    for (const { item_id, instituicao, ativa } of salvos) {
      if (ativa) itens.set(item_id, instituicao);
      else itens.delete(item_id);
    }
    const previa = await new PreviaSincronizacaoService(prisma, new Relogio()).consultarItens(inicio.data, itens);
    console.log(JSON.stringify(previa));
  } catch {
    console.error("Não foi possível calcular a prévia da sincronização.");
    process.exitCode = 1;
  } finally {
    await prisma.$disconnect();
  }
}
