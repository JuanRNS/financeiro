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

type ItemConfigurado = { instituicao: string | null; ativa: boolean; createdAt: Date | null };

export async function todosItensConfigurados(prisma: PrismaService, userId: string) {
  const itens = new Map<string, ItemConfigurado>();
  for (const id of (process.env.PLUGGY_ITEM_IDS ?? "").split(",")) {
    const itemId = id.trim().toLowerCase();
    if (itemId) itens.set(itemId, { instituicao: null, ativa: true, createdAt: null });
  }

  const salvos = await prisma.pluggyConnection.findMany({ where: { userId }, orderBy: { createdAt: "asc" } });
  for (const { itemId, instituicao, ativa, createdAt } of salvos) {
    itens.set(itemId, { instituicao, ativa, createdAt });
  }
  return itens;
}

export async function itensConfigurados(prisma: PrismaService, userId: string): Promise<Map<string, string | null>> {
  const itens = await todosItensConfigurados(prisma, userId);
  return new Map([...itens].flatMap(([id, item]) => item.ativa ? [[id, item.instituicao]] : []));
}

export async function itensDesativados(prisma: PrismaService, userId: string): Promise<Set<string>> {
  const itens = await prisma.pluggyConnection.findMany({ where: { userId, ativa: false }, select: { itemId: true } });
  return new Set(itens.map(({ itemId }) => itemId));
}
