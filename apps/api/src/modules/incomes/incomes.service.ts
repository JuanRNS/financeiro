import { ConflictException, Injectable, NotFoundException } from "@nestjs/common";
import type { DataISO } from "@financeiro/shared";
import { usuarioAtualId } from "../../common/current-user";
import { PrismaService } from "../../common/prisma.service";
import { paraDate } from "../transactions/datas";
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
    const lancamento = await this.prisma.transaction.findFirst({ where: { id, userId }, select: { tipo: true, valorCentavos: true, dataCompra: true } });
    if (!lancamento) throw new NotFoundException("lançamento não encontrado");
    if (lancamento.tipo !== "receita") throw new ConflictException("só receitas podem ser marcadas como recebidas");
    return this.liquidar(id, paraDate(new Date().toISOString().slice(0, 10)), lancamento.valorCentavos, true);
  }

  async liquidar(id: string, data: DataISO, centavos: number, quitaRestante: boolean, movimentoId?: string): Promise<Transaction> {
    const userId = await usuarioAtualId(this.prisma);
    return this.prisma.$transaction(async (tx) => {
      const lancamento = await tx.transaction.findFirst({ where: { id, userId }, select: { id: true, tipo: true, accountId: true, valorCentavos: true, status: true } });
      if (!lancamento) throw new NotFoundException("lançamento não encontrado");
      if (lancamento.tipo !== "receita" && lancamento.tipo !== "gasto") throw new ConflictException("só receitas e despesas podem ser liquidadas");
      if (lancamento.status !== "prevista") throw new ConflictException("lançamento já liquidado ou cancelado");
      const anteriores = await tx.liquidacaoOcorrencia.findMany({ where: { ocorrenciaId: id }, select: { centavos: true, quitaRestante: true } });
      if (anteriores.some((l) => l.quitaRestante)) throw new ConflictException("a ocorrência já foi quitada");
      const pago = anteriores.reduce((soma, l) => soma + l.centavos, 0);
      const restante = lancamento.valorCentavos - pago;
      if (centavos <= 0 || (!quitaRestante && centavos > restante)) throw new ConflictException("valor deve ser positivo e não pode exceder o saldo restante");
      if (movimentoId) {
        const movimento = await tx.transaction.findFirst({ where: { id: movimentoId, userId, origem: "pluggy", status: "confirmada" }, select: { accountId: true, tipo: true } });
        if (!movimento || movimento.accountId !== lancamento.accountId || movimento.tipo !== lancamento.tipo) throw new ConflictException("movimento Pluggy não confirmado ou incompatível com a conta e o tipo");
      }
      const total = pago + centavos;
      const quita = quitaRestante || total === lancamento.valorCentavos;
      await tx.liquidacaoOcorrencia.create({ data: { ocorrenciaId: id, ...(movimentoId && { movimentoId }), data: paraDate(data), centavos, quitaRestante: quita } });
      if (quita) await tx.transaction.updateMany({ where: { id, userId, status: "prevista" }, data: { status: "confirmada", realizadoEm: paraDate(data) } });
      return tx.transaction.findUniqueOrThrow({ where: { id } });
    }, { isolationLevel: "Serializable" }).catch((erro: unknown) => {
      if (typeof erro === "object" && erro !== null && "code" in erro && erro.code === "P2034") {
        throw new ConflictException("a ocorrência mudou durante a liquidação; atualize e tente novamente");
      }
      throw erro;
    });
  }
}
