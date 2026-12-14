import { ConflictException, Injectable, NotFoundException } from "@nestjs/common";
import { usuarioAtualId } from "../../common/current-user";
import { PrismaService } from "../../common/prisma.service";
import type { Transaction } from "../../generated/prisma/client";

/** Receitas futuras ficam `prevista` até o usuário marcar o recebimento. */
@Injectable()
export class IncomesService {
  constructor(private readonly prisma: PrismaService) {}

  async listarPrevistas(): Promise<Transaction[]> {
    const userId = await usuarioAtualId(this.prisma);
    return this.prisma.transaction.findMany({
      where: { userId, tipo: "receita", status: "prevista" },
      orderBy: [{ dataCompra: "asc" }, { createdAt: "asc" }],
    });
  }

  async confirmar(id: string): Promise<Transaction> {
    const userId = await usuarioAtualId(this.prisma);
    const lancamento = await this.prisma.transaction.findFirst({ where: { id, userId }, select: { tipo: true } });
    if (!lancamento) throw new NotFoundException("lançamento não encontrado");
    if (lancamento.tipo !== "receita") throw new ConflictException("só receitas podem ser marcadas como recebidas");
    // A condição no update impede confirmar duas vezes, mesmo em requisições concorrentes.
    const marcadas = await this.prisma.transaction.updateMany({ where: { id, status: "prevista" }, data: { status: "confirmada" } });
    if (marcadas.count === 0) throw new ConflictException("só receitas previstas podem ser marcadas como recebidas");
    return this.prisma.transaction.findUniqueOrThrow({ where: { id } });
  }
}
