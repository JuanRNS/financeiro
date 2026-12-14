import { Injectable } from "@nestjs/common";
import type { Mes, PainelMes } from "@financeiro/shared";
import { usuarioAtualId } from "../../common/current-user";
import { PrismaService } from "../../common/prisma.service";
import { InvoicesService } from "../transactions/invoices.service";

@Injectable()
export class DashboardService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly faturas: InvoicesService,
  ) {}

  async painel(mes: Mes): Promise<PainelMes> {
    const userId = await usuarioAtualId(this.prisma);
    // Transferências e canceladas ficam fora de todas as somas do painel.
    const linhas = await this.prisma.transaction.findMany({
      where: { userId, mesCompetencia: mes, tipo: { in: ["gasto", "receita"] }, status: { not: "cancelada" } },
      select: {
        tipo: true,
        status: true,
        valorCentavos: true,
        installmentPurchaseId: true,
        recurrenceId: true,
        category: { select: { nome: true, cor: true } },
      },
    });

    const totais = { receitaPrevista: 0, receitaRecebida: 0, gastoPrevisto: 0, gastoConfirmado: 0, parcelas: 0, recorrencias: 0 };
    const porCategoria = new Map<string, { categoria: string; cor: string; totalCentavos: number }>();
    for (const linha of linhas) {
      const valor = linha.valorCentavos;
      if (linha.tipo === "receita") {
        if (linha.status === "prevista") totais.receitaPrevista += valor;
        else totais.receitaRecebida += valor;
        continue;
      }
      if (linha.status === "prevista") totais.gastoPrevisto += valor;
      else totais.gastoConfirmado += valor;
      if (linha.installmentPurchaseId) totais.parcelas += valor;
      if (linha.recurrenceId) totais.recorrencias += valor;
      const categoria = linha.category ?? { nome: "Sem categoria", cor: "#6b7280" };
      const atual = porCategoria.get(categoria.nome) ?? { categoria: categoria.nome, cor: categoria.cor, totalCentavos: 0 };
      atual.totalCentavos += valor;
      porCategoria.set(categoria.nome, atual);
    }

    return {
      mes,
      receitas: { previstasCentavos: totais.receitaPrevista, recebidasCentavos: totais.receitaRecebida },
      gastos: { previstosCentavos: totais.gastoPrevisto, confirmadosCentavos: totais.gastoConfirmado },
      parcelasDoMesCentavos: totais.parcelas,
      recorrenciasDoMesCentavos: totais.recorrencias,
      faturasAbertas: await this.faturas.aPagar(),
      gastosPorCategoria: [...porCategoria.values()].sort((a, b) => b.totalCentavos - a.totalCentavos),
      saldoProjetadoCentavos:
        totais.receitaPrevista + totais.receitaRecebida - totais.gastoPrevisto - totais.gastoConfirmado,
    };
  }
}
