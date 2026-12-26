import { BadRequestException, ConflictException, Injectable, NotFoundException } from "@nestjs/common";
import type { DataISO } from "@financeiro/shared";
import { usuarioAtualId } from "../../common/current-user";
import { PrismaService } from "../../common/prisma.service";
import { Relogio } from "../../common/relogio";
import type { Prisma, Transaction } from "../../generated/prisma/client";
import { paraDataISO, paraDate } from "../transactions/datas";

type Ocorrencia = Pick<Transaction, "id" | "tipo" | "invoiceId" | "accountId" | "status" | "origem" | "realizadoEm" | "valorCentavos">;

@Injectable()
export class IncomesService {
  constructor(private readonly prisma: PrismaService, private readonly relogio: Relogio) {}

  async listarPrevistas(): Promise<(Transaction & { restanteCentavos: number })[]> {
    const userId = await usuarioAtualId(this.prisma);
    const previstas = await this.prisma.transaction.findMany({
      where: { userId, tipo: "receita", status: "prevista", account: { oculta: false } },
      include: { liquidacoes: { select: { centavos: true } } },
      orderBy: [{ dataCompra: "asc" }, { createdAt: "asc" }],
    });
    return previstas.map(({ liquidacoes, ...lancamento }) => ({
      ...lancamento,
      restanteCentavos: lancamento.valorCentavos - liquidacoes.reduce((total, l) => total + l.centavos, 0),
    }));
  }

  async opcoesLiquidacao(id: string) {
    const userId = await usuarioAtualId(this.prisma);
    const ocorrencia = await this.buscarOcorrencia(this.prisma, id, userId);
    const [liquidado, movimentos] = await Promise.all([
      this.totalLiquidado(this.prisma, id),
      this.prisma.transaction.findMany({
        where: {
          userId, accountId: ocorrencia.accountId, tipo: ocorrencia.tipo, origem: "pluggy",
          status: "confirmada", valorCentavos: { gt: 0 }, dataCompra: { lte: paraDate(this.relogio.hoje()) }, liquidacaoBancaria: null,
        },
        select: { id: true, descricao: true, dataCompra: true, valorCentavos: true },
        orderBy: [{ dataCompra: "desc" }, { id: "asc" }],
        take: 100,
      }),
    ]);
    return { restanteCentavos: ocorrencia.valorCentavos - liquidado,
      movimentos: movimentos.map((m) => ({ ...m, dataCompra: paraDataISO(m.dataCompra) })) };
  }

  async confirmar(id: string): Promise<Transaction> {
    return this.registrar(id, this.relogio.hoje(), null, false, undefined, true);
  }

  async liquidar(id: string, data: DataISO, centavos: number, quitaRestante: boolean, movimentoId?: string): Promise<Transaction> {
    return this.registrar(id, data, centavos, quitaRestante, movimentoId, false);
  }

  private async registrar(
    id: string, data: DataISO, centavos: number | null, quitaRestante: boolean, movimentoId: string | undefined, somenteReceita: boolean,
  ): Promise<Transaction> {
    const userId = await usuarioAtualId(this.prisma);
    return this.prisma.$transaction(async (tx) => {
      const ids = movimentoId ? [id, movimentoId] : [id];
      // Ordenação estável para que duas conciliações que referenciem as mesmas linhas nunca invertam os locks.
      await tx.$queryRaw`SELECT id FROM transactions WHERE user_id = ${userId} AND id = ANY(${ids}::text[]) ORDER BY id FOR UPDATE`;
      const ocorrencia = await this.buscarOcorrencia(tx, id, userId);
      if (somenteReceita && (ocorrencia.tipo !== "receita" || ocorrencia.status !== "prevista")) {
        throw new ConflictException("só receitas previstas podem ser marcadas como recebidas");
      }
      const restante = ocorrencia.valorCentavos - await this.totalLiquidado(tx, id);
      const valor = centavos ?? restante;
      if (!Number.isInteger(valor) || valor <= 0 || valor > 2_147_483_647 ||
          (valor > restante && !quitaRestante)) {
        throw new BadRequestException("confira o valor recebido ou pago e indique se ele quita o restante");
      }

      let dataEfetiva = data;
      if (movimentoId) {
        const movimento = await tx.transaction.findFirst({
          where: { id: movimentoId, userId, origem: "pluggy", status: "confirmada", liquidacaoBancaria: null },
          select: { dataCompra: true, valorCentavos: true, accountId: true, tipo: true },
        });
        if (!movimento || movimento.accountId !== ocorrencia.accountId ||
            movimento.tipo !== ocorrencia.tipo || movimento.valorCentavos !== valor) {
          throw new ConflictException("selecione um movimento compatível e ainda sem vínculo");
        }
        dataEfetiva = paraDataISO(movimento.dataCompra);
      }
      if (dataEfetiva > this.relogio.hoje()) throw new BadRequestException("a liquidação não pode ter data futura");

      const quita = quitaRestante || valor === restante;
      await tx.liquidacaoOcorrencia.create({
        data: { ocorrenciaId: id, movimentoId: movimentoId ?? null, data: paraDate(dataEfetiva), centavos: valor, quitaRestante: quita },
      });
      return tx.transaction.update({
        where: { id }, data: { status: quita ? "confirmada" : "prevista", realizadoEm: quita ? paraDate(dataEfetiva) : null },
      });
    });
  }

  private async buscarOcorrencia(tx: Prisma.TransactionClient, id: string, userId: string): Promise<Ocorrencia> {
    const ocorrencia = await tx.transaction.findFirst({
      where: { id, userId, account: { oculta: false } },
      select: { id: true, tipo: true, accountId: true, status: true, valorCentavos: true, invoiceId: true, origem: true, realizadoEm: true },
    });
    if (!ocorrencia) throw new NotFoundException("lançamento não encontrado");
    const revisavel = ocorrencia.status === "confirmada" && !ocorrencia.realizadoEm;
    if (ocorrencia.origem === "pluggy" || ocorrencia.invoiceId || ocorrencia.tipo === "transferencia" ||
        (ocorrencia.status !== "prevista" && !revisavel)) {
      throw new ConflictException("selecione uma receita ou despesa à vista pendente ou sem confirmação de liquidação");
    }
    return ocorrencia;
  }

  private async totalLiquidado(tx: Prisma.TransactionClient, ocorrenciaId: string): Promise<number> {
    const total = await tx.liquidacaoOcorrencia.aggregate({ where: { ocorrenciaId }, _sum: { centavos: true } });
    return total._sum.centavos ?? 0;
  }
}
