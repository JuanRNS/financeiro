import type { PrismaService } from "../../common/prisma.service";
import type { PluggyConta } from "./pluggy.tipos";

const INSTITUICOES = [
  { nome: "Bradesco", padrao: /bradesco/i },
  { nome: "Mercado Pago", padrao: /mercado\s*pago/i },
  { nome: "Banco do Brasil", padrao: /banco\s+do\s+brasil/i },
  { nome: "Banco PAN", padrao: /\b(?:banco\s*)?pan\b/i },
];

export function identificarInstituicao(contas: PluggyConta[]): string | undefined {
  return INSTITUICOES.find(({ padrao }) => contas.some(
    (conta) => padrao.test(conta.name) || padrao.test(conta.marketingName ?? ""),
  ))?.nome;
}

export async function itensConfigurados(prisma: PrismaService, userId: string): Promise<Map<string, string | null>> {
  // Os IDs do .env anteriores ao widget continuam válidos.
  const itens = new Map<string, string | null>();
  for (const id of (process.env.PLUGGY_ITEM_IDS ?? "").split(",")) {
    if (id.trim()) itens.set(id.trim(), null);
  }

  const salvos = await prisma.pluggyConnection.findMany({ where: { userId }, orderBy: { createdAt: "asc" } });
  for (const { itemId, instituicao } of salvos) itens.set(itemId, instituicao);
  return itens;
}
