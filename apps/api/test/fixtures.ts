import type { TipoCategoria } from "@financeiro/shared";
import type { PrismaService } from "../src/common/prisma.service";

/** "Hoje" fixo dos testes, para que status e fechamento não dependam da data real. */
export const HOJE_DOS_TESTES = "2026-10-18";

/** Relógio fixo para `overrideProvider(Relogio).useValue(...)`. */
export const relogioFixo = { hoje: (): string => HOJE_DOS_TESTES };

/** Cartão Nubank: fecha dia 3 e vence dia 10. */
export async function criarNubank(prisma: PrismaService, userId: string): Promise<string> {
  const conta = await prisma.account.create({
    data: { userId, nome: "Nubank", tipo: "cartao", creditCard: { create: { diaFechamento: 3, diaVencimento: 10, limite: 500000 } } },
  });
  return conta.id;
}

export async function criarCorrente(prisma: PrismaService, userId: string, nome = "Corrente"): Promise<string> {
  const conta = await prisma.account.create({ data: { userId, nome, tipo: "corrente" } });
  return conta.id;
}

export async function criarCategoria(prisma: PrismaService, userId: string, tipo: TipoCategoria = "gasto"): Promise<string> {
  const categoria = await prisma.category.create({ data: { userId, nome: `Categoria de ${tipo}`, tipo, cor: "#6b7280", icone: "ellipsis" } });
  return categoria.id;
}
