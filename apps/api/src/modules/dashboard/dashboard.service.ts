import { Injectable } from "@nestjs/common";
import { somarMeses } from "@financeiro/shared";
import type { Mes, PainelMes } from "@financeiro/shared";
import { usuarioAtualId } from "../../common/current-user";
import { PrismaService } from "../../common/prisma.service";
import { Relogio } from "../../common/relogio";
import { paraDate } from "../transactions/datas";
import { InvoicesService } from "../transactions/invoices.service";
import { calcularCaixaDoUsuario } from "./caixa.service";

const FATURAS_SEM_DETALHAMENTO = "Faturas sem detalhamento";

@Injectable()
export class DashboardService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly faturas: InvoicesService,
    private readonly relogio: Relogio,
  ) {}

  async painel(mes: Mes): Promise<PainelMes> {
    const userId = await usuarioAtualId(this.prisma);
    const dataAtual = this.relogio.hoje();
    const vencimento = { gte: paraDate(`${mes}-01`), lt: paraDate(`${somarMeses(mes, 1)}-01`) };
    // As compras e as faturas precisam ser lidas no mesmo instante para a diferença não contar compras duas vezes.
    const [linhas, cartoes, caixa, faturasAbertas] = await this.prisma.$transaction(async (tx) => {
      const linhas = await tx.transaction.findMany({
        where: {
          userId, account: { oculta: false }, mesCompetencia: mes, tipo: { in: ["gasto", "receita"] },
          status: { not: "cancelada" }, liquidacaoBancaria: null,
        },
        select: {
          tipo: true,
          status: true,
          valorCentavos: true,
          accountId: true,
          invoiceId: true,
          installmentPurchaseId: true,
          recurrenceId: true,
          category: { select: { nome: true, cor: true } },
          liquidacoes: { select: { centavos: true, quitaRestante: true } },
        },
      });
      const cartoes = await tx.creditCard.findMany({
        where: { account: { userId, oculta: false }, pluggyBills: { some: { vencimento } } },
        select: {
          accountId: true,
          pluggyBills: { where: { vencimento }, select: { vencimento: true, fechamento: true, totalCentavos: true } },
          account: {
            select: {
              invoices: {
                where: { mesReferencia: mes },
                select: {
                  id: true,
                  dataFechamento: true,
                  dataVencimento: true,
                  transactions: {
                    where: { tipo: "gasto", status: { not: "cancelada" }, mesCompetencia: { not: mes } },
                    select: { id: true },
                    take: 1,
                  },
                },
              },
            },
          },
        },
      });
      const { caixa, restantePorFatura } = await calcularCaixaDoUsuario(tx, userId, mes, dataAtual);
      const faturasAbertas = await this.faturas.aPagarDoUsuario(tx, userId, dataAtual, restantePorFatura);
      return [linhas, cartoes, caixa, faturasAbertas] as const;
    }, { isolationLevel: "RepeatableRead", timeout: 15_000 });

    const totais = { receitaPrevista: 0, receitaRecebida: 0, gastoPrevisto: 0, gastoConfirmado: 0, parcelas: 0, recorrencias: 0 };
    const porCategoria = new Map<string, { categoria: string; cor: string; totalCentavos: number }>();
    for (const linha of linhas) {
      const liquidado = linha.liquidacoes.reduce((soma, baixa) => soma + baixa.centavos, 0);
      const realizado = linha.liquidacoes.length ? liquidado : linha.status === "confirmada" ? linha.valorCentavos : 0;
      const previsto = linha.status === "prevista" ? linha.valorCentavos - liquidado : 0;
      const valor = realizado + previsto;
      if (linha.tipo === "receita") {
        totais.receitaPrevista += previsto;
        totais.receitaRecebida += realizado;
        continue;
      }
      totais.gastoPrevisto += previsto;
      totais.gastoConfirmado += realizado;
      if (linha.installmentPurchaseId) totais.parcelas += valor;
      if (linha.recurrenceId) totais.recorrencias += valor;
      const categoria = linha.category ?? { nome: "Sem categoria", cor: "#6b7280" };
      const atual = porCategoria.get(categoria.nome) ?? { categoria: categoria.nome, cor: categoria.cor, totalCentavos: 0 };
      atual.totalCentavos += valor;
      porCategoria.set(categoria.nome, atual);
    }

    const hoje = paraDate(dataAtual);
    let complemento = 0;
    for (const { accountId, pluggyBills, account } of cartoes) {
      const [banco] = pluggyBills;
      if (pluggyBills.length !== 1 || !banco || banco.totalCentavos <= 0) continue;
      const { fechamento, vencimento, totalCentavos } = banco;
      if ((fechamento ?? vencimento) > hoje || (fechamento && fechamento > vencimento)) continue;

      const [local] = account.invoices;
      if (local && (+local.dataVencimento !== +vencimento ||
          (fechamento && +local.dataFechamento !== +fechamento) || local.transactions.length)) continue;

      const gastosDoCartao = linhas.filter((linha) => linha.tipo === "gasto" && linha.accountId === accountId);
      if (gastosDoCartao.some((linha) => linha.invoiceId !== local?.id)) continue;

      let bruto = 0;
      let liquido = 0;
      for (const { valorCentavos } of gastosDoCartao) {
        bruto += Math.max(0, valorCentavos);
        liquido += valorCentavos;
      }
      // Créditos podem reduzir uma fatura já detalhada. A diferença, nesse caso, não comprova compras ausentes.
      if (liquido < 0 || bruto >= totalCentavos) continue;
      complemento += totalCentavos - liquido;
    }

    if (complemento > 0) {
      totais.gastoConfirmado += complemento;
      const categoria = porCategoria.get(FATURAS_SEM_DETALHAMENTO);
      porCategoria.set(FATURAS_SEM_DETALHAMENTO, {
        categoria: FATURAS_SEM_DETALHAMENTO,
        cor: categoria?.cor ?? "#6b7280",
        totalCentavos: (categoria?.totalCentavos ?? 0) + complemento,
      });
    }

    return {
      mes,
      receitas: { previstasCentavos: totais.receitaPrevista, recebidasCentavos: totais.receitaRecebida },
      gastos: { previstosCentavos: totais.gastoPrevisto, confirmadosCentavos: totais.gastoConfirmado },
      parcelasDoMesCentavos: totais.parcelas,
      recorrenciasDoMesCentavos: totais.recorrencias,
      faturasAbertas,
      gastosPorCategoria: [...porCategoria.values()].sort((a, b) => b.totalCentavos - a.totalCentavos),
      caixa,
      saldoProjetadoCentavos: caixa.saldoFinalCentavos,
    };
  }
}
