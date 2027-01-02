import { Injectable } from "@nestjs/common";
import type { DataISO } from "@financeiro/shared";
import { PrismaService } from "../../common/prisma.service";
import { paraDate } from "../transactions/datas";
import { RecurrencesService } from "../recurrences/recurrences.service";

export interface ResumoDoJob {
  previstasGeradas: number;
  faturasFechadas: number;
  lancamentosConfirmados: number;
  comprasQuitadas: number;
}

/** Rotina diária idempotente: rodar de novo no mesmo dia não muda nada, e um dia atrasado recupera os perdidos. */
@Injectable()
export class DailyJob {
  constructor(
    private readonly prisma: PrismaService,
    private readonly recorrencias: RecurrencesService,
  ) {}

  async executar(hoje: DataISO): Promise<ResumoDoJob> {
    const previstasGeradas = await this.recorrencias.gerarPrevistas(hoje);
    const { faturasFechadas, confirmadasNoFechamento } = await this.fecharFaturas(hoje);
    const realizados = await this.confirmarRealizados(hoje);
    const comprasQuitadas = await this.quitarCompras();
    return { previstasGeradas, faturasFechadas, lancamentosConfirmados: confirmadasNoFechamento + realizados, comprasQuitadas };
  }

  /**
   * Fecha as faturas cujo fechamento já passou e confirma, nas faturas não abertas, as parcelas e os gastos já realizados;
   * gasto com data futura em fatura paga antecipadamente espera o seu dia (passo seguinte).
   */
  private fecharFaturas(hoje: DataISO): Promise<{ faturasFechadas: number; confirmadasNoFechamento: number }> {
    return this.prisma.$transaction(async (tx) => {
      const fechadas = await tx.invoice.updateMany({
        where: { status: "aberta", dataFechamento: { lt: paraDate(hoje) } },
        data: { status: "fechada" },
      });
      const confirmadas = await tx.transaction.updateMany({
        where: {
          tipo: "gasto",
          status: "prevista",
          invoice: { status: { not: "aberta" } },
          OR: [{ installmentPurchaseId: { not: null } }, { dataCompra: { lte: paraDate(hoje) } }],
        },
        data: { status: "confirmada" },
      });
      return { faturasFechadas: fechadas.count, confirmadasNoFechamento: confirmadas.count };
    });
  }

  /**
   * O dia previsto atualiza o registro das compras no cartão e das transferências internas.
   * Despesas à vista, receitas e pagamentos agendados de fatura exigem evidência de liquidação.
   */
  private async confirmarRealizados(hoje: DataISO): Promise<number> {
    const confirmados = await this.prisma.transaction.updateMany({
      where: {
        status: "prevista", installmentPurchaseId: null, dataCompra: { lte: paraDate(hoje) },
        OR: [{ tipo: "gasto", invoiceId: { not: null } }, { tipo: "transferencia", invoiceId: null }],
      },
      data: { status: "confirmada" },
    });
    return confirmados.count;
  }

  /** Compra ativa sem nenhuma parcela não cancelada fora de fatura paga vira `quitada`. */
  private async quitarCompras(): Promise<number> {
    const quitadas = await this.prisma.installmentPurchase.updateMany({
      where: { status: "ativa", transactions: { none: { status: { not: "cancelada" }, invoice: { status: { not: "paga" } } } } },
      data: { status: "quitada" },
    });
    return quitadas.count;
  }
}
