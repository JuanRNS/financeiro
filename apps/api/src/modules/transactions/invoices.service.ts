import { BadRequestException, ConflictException, Injectable, NotFoundException } from "@nestjs/common";
import { compararDatas, datasDaFatura, mesDe, mesReferenciaDaCompra } from "@financeiro/shared";
import type { DataISO, DiasCartao, FaturaPagar, Mes, PainelMes } from "@financeiro/shared";
import { usuarioAtualId } from "../../common/current-user";
import { PrismaService } from "../../common/prisma.service";
import { Relogio } from "../../common/relogio";
import type { Invoice, Prisma } from "../../generated/prisma/client";
import { buscarContaAtiva } from "./contas";
import { paraDataISO, paraDate, statusPelaData } from "./datas";
import { paraFaturaResposta, paraLancamentoResposta } from "./respostas";
import type { FaturaDetalhe, FaturaResposta } from "./respostas";

// Pagamentos (transferências) também levam o invoiceId, mas não compõem o total.
const GASTOS_DA_FATURA = { tipo: "gasto", status: { not: "cancelada" } } as const;

/** "2026-11" → "11/2026" */
const mesLegivel = (mes: Mes): string => `${mes.slice(5, 7)}/${mes.slice(0, 4)}`;

const mensagemFaturaPaga = (mesReferencia: Mes): string => `Fatura de ${mesLegivel(mesReferencia)} já está paga`;

@Injectable()
export class InvoicesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly relogio: Relogio,
  ) {}

  /** Fatura do cartão no mês de referência; criada sob demanda, já `fechada` se o fechamento passou. */
  async buscarOuCriar(tx: Prisma.TransactionClient, accountId: string, mesReferencia: Mes): Promise<Invoice> {
    const cartao = await tx.creditCard.findUnique({ where: { accountId } });
    if (!cartao) throw new BadRequestException("a conta não é um cartão");
    const { dataFechamento, dataVencimento } = datasDaFatura(mesReferencia, cartao);
    return tx.invoice.upsert({
      where: { accountId_mesReferencia: { accountId, mesReferencia } },
      create: {
        accountId,
        mesReferencia,
        dataFechamento: paraDate(dataFechamento),
        dataVencimento: paraDate(dataVencimento),
        status: this.statusPeloFechamento(dataFechamento),
      },
      update: {},
    });
  }

  garantirNaoPaga(invoice: Pick<Invoice, "status" | "mesReferencia">): void {
    if (invoice.status === "paga") throw new ConflictException(mensagemFaturaPaga(invoice.mesReferencia));
  }

  async listar(accountId?: string): Promise<FaturaResposta[]> {
    const userId = await usuarioAtualId(this.prisma);
    const faturas = await this.prisma.invoice.findMany({
      where: { account: { userId, oculta: false }, ...(accountId !== undefined && { accountId }) },
      orderBy: [{ mesReferencia: "desc" }, { accountId: "asc" }],
    });
    const totalDe = await this.totais(faturas.map((f) => f.id));
    return faturas.map((fatura) => paraFaturaResposta(fatura, totalDe(fatura.id)));
  }

  /**
   * Faturas a pagar de todos os cartões: as fechadas não pagas e a aberta do ciclo atual (a que receberia
   * uma compra feita hoje), por vencimento. Faturas de ciclos futuros ficam de fora.
   */
  async aPagar(): Promise<PainelMes["faturasAbertas"]> {
    const userId = await usuarioAtualId(this.prisma);
    const faturas = await this.prisma.invoice.findMany({
      where: { account: { userId, oculta: false }, status: { not: "paga" } },
      include: { account: { select: { nome: true, creditCard: true } } },
      orderBy: [{ dataVencimento: "asc" }, { accountId: "asc" }],
    });
    const devidas = faturas.filter((f) => f.account.creditCard && this.pagavel(f, f.account.creditCard));
    const totalDe = await this.totais(devidas.map((f) => f.id));
    return devidas.map((f) => ({
      invoiceId: f.id,
      conta: f.account.nome,
      mesReferencia: f.mesReferencia,
      dataVencimento: paraDataISO(f.dataVencimento),
      totalCentavos: totalDe(f.id),
      status: f.status,
    }));
  }

  async detalhar(id: string): Promise<FaturaDetalhe> {
    const userId = await usuarioAtualId(this.prisma);
    const fatura = await this.prisma.invoice.findFirst({
      where: { id, account: { userId } },
      include: { transactions: { where: GASTOS_DA_FATURA, orderBy: [{ dataCompra: "asc" }, { createdAt: "asc" }] } },
    });
    if (!fatura) throw new NotFoundException("fatura não encontrada");
    const { transactions, ...dados } = fatura;
    const totalCentavos = transactions.reduce((soma, t) => soma + t.valorCentavos, 0);
    return { ...paraFaturaResposta(dados, totalCentavos), itens: transactions.map(paraLancamentoResposta) };
  }

  /** Registra o pagamento integral: transferência da conta de origem para o cartão e fatura `paga`. */
  async pagar(invoiceId: string, dados: FaturaPagar): Promise<FaturaDetalhe> {
    const userId = await usuarioAtualId(this.prisma);
    const fatura = await this.prisma.invoice.findFirst({
      where: { id: invoiceId, account: { userId } },
      include: { account: { select: { creditCard: true } } },
    });
    if (!fatura) throw new NotFoundException("fatura não encontrada");
    this.garantirNaoPaga(fatura);
    if (fatura.account.creditCard && !this.pagavel(fatura, fatura.account.creditCard)) {
      throw new ConflictException("Só é possível pagar a fatura fechada ou a do ciclo atual");
    }
    const origem = await buscarContaAtiva(this.prisma, userId, dados.contaOrigemId);
    if (origem.tipo === "cartao") throw new BadRequestException("a conta de origem do pagamento não pode ser um cartão");
    await this.prisma.$transaction(async (tx) => {
      // A condição no update impede dois pagamentos concorrentes da mesma fatura.
      const marcadas = await tx.invoice.updateMany({ where: { id: invoiceId, status: { not: "paga" } }, data: { status: "paga" } });
      if (marcadas.count === 0) throw new ConflictException(mensagemFaturaPaga(fatura.mesReferencia));
      const total = await tx.transaction.aggregate({ where: { invoiceId, ...GASTOS_DA_FATURA }, _sum: { valorCentavos: true } });
      const valorCentavos = total._sum.valorCentavos ?? 0;
      if (valorCentavos <= 0) {
        throw new BadRequestException(`Fatura de ${mesLegivel(fatura.mesReferencia)} não tem valor a pagar`);
      }
      await tx.transaction.create({
        data: {
          userId,
          accountId: origem.id,
          contaDestinoId: fatura.accountId,
          invoiceId,
          tipo: "transferencia",
          valorCentavos,
          descricao: `Pagamento da fatura ${mesLegivel(fatura.mesReferencia)}`,
          dataCompra: paraDate(dados.data),
          mesCompetencia: mesDe(dados.data),
          status: statusPelaData(dados.data, this.relogio.hoje()),
          origem: "web",
        },
      });
    });
    return this.detalhar(invoiceId);
  }

  /**
   * Desfaz o pagamento: cancela a(s) transferência(s) da fatura e a devolve a `fechada` ou `aberta` pela data
   * de fechamento. Atua direto no banco porque o `TransactionsService` bloqueia linhas de fatura paga.
   */
  async cancelarPagamento(invoiceId: string): Promise<FaturaDetalhe> {
    const userId = await usuarioAtualId(this.prisma);
    const fatura = await this.prisma.invoice.findFirst({ where: { id: invoiceId, account: { userId } } });
    if (!fatura) throw new NotFoundException("fatura não encontrada");
    const naoPaga = new ConflictException(`Fatura de ${mesLegivel(fatura.mesReferencia)} não está paga`);
    if (fatura.status !== "paga") throw naoPaga;
    const status = this.statusPeloFechamento(paraDataISO(fatura.dataFechamento));
    await this.prisma.$transaction(async (tx) => {
      // A condição no update impede dois cancelamentos concorrentes.
      const marcadas = await tx.invoice.updateMany({ where: { id: invoiceId, status: "paga" }, data: { status } });
      if (marcadas.count === 0) throw naoPaga;
      await tx.transaction.updateMany({
        where: { invoiceId, tipo: "transferencia", status: { not: "cancelada" } },
        data: { status: "cancelada" },
      });
    });
    return this.detalhar(invoiceId);
  }

  private statusPeloFechamento(dataFechamento: DataISO): "aberta" | "fechada" {
    return compararDatas(dataFechamento, this.relogio.hoje()) < 0 ? "fechada" : "aberta";
  }

  /** Não paga e no ciclo atual ou anterior; uma `aberta` antiga (job ainda não a fechou) também conta. */
  private pagavel(fatura: Pick<Invoice, "status" | "mesReferencia">, dias: DiasCartao): boolean {
    return fatura.status !== "paga" && fatura.mesReferencia <= mesReferenciaDaCompra(this.relogio.hoje(), dias);
  }

  private async totais(invoiceIds: string[]): Promise<(id: string) => number> {
    const totais = await this.prisma.transaction.groupBy({
      by: ["invoiceId"],
      where: { invoiceId: { in: invoiceIds }, ...GASTOS_DA_FATURA },
      _sum: { valorCentavos: true },
    });
    return (id) => totais.find((t) => t.invoiceId === id)?._sum.valorCentavos ?? 0;
  }
}
