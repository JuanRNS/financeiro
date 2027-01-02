import { BadRequestException, NotFoundException } from "@nestjs/common";
import type { PrismaService } from "../../common/prisma.service";
import type { Account, CreditCard } from "../../generated/prisma/client";

export type ContaComCartao = Account & { creditCard: CreditCard | null };

/** Conta do usuário apta a receber lançamentos: 404 se não existir, 400 se estiver inativa. */
export async function buscarContaAtiva(prisma: Pick<PrismaService, "account">, userId: string, id: string): Promise<ContaComCartao> {
  const conta = await prisma.account.findFirst({ where: { id, userId }, include: { creditCard: true } });
  if (!conta) throw new NotFoundException("conta não encontrada");
  if (!conta.ativo) throw new BadRequestException(`a conta ${conta.nome} está inativa`);
  return conta;
}
