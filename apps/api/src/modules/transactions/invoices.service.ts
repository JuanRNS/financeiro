import { BadRequestException, ConflictException, Injectable, NotFoundException } from "@nestjs/common";
import { compararDatas, datasDaFatura, mesDe, mesReferenciaDaCompra } from "@financeiro/shared";
import type { DataISO, DiasCartao, FaturaPagar, Mes, PainelMes } from "@financeiro/shared";
import { usuarioAtualId } from "../../common/current-user";
import { PrismaService } from "../../common/prisma.service";
import { Relogio } from "../../common/relogio";
import type { Invoice, Prisma } from "../../generated/prisma/client";
import { buscarContaAtiva } from "./contas";
import { carregarFaturasCaixa } from "./faturas-caixa";
import { paraDataISO, paraDate, statusPelaData } from "./datas";
import { paraFaturaResposta, paraLancamentoResposta } from "./respostas";
import type { FaturaDetalhe, FaturaResposta } from "./respostas";

// Pagamentos (transferências) também levam o invoiceId, mas não compõem o total.
const PAGAMENTOS_DA_FATURA = { tipo: "transferencia", status: { not: "cancelada" } } as const;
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
    const hoje = this.relogio.hoje();
    return this.prisma.$transaction((tx) => this.aPagarDoUsuario(tx, userId, hoje), { isolationLevel: "RepeatableRead" });
  }

  async aPagarDoUsuario(
    tx: Prisma.TransactionClient, userId: string, hoje: DataISO, saldosJaCalculados?: ReadonlyMap<string, number>,
  ): Promise<PainelMes["faturasAbertas"]> {
    const faturas = await tx.invoice.findMany({
      where: { account: { userId, oculta: false }, status: { not: "paga" } },
      include: { account: { select: { nome: true, creditCard: true } } },
      orderBy: [{ dataVencimento: "asc" }, { accountId: "asc" }],
    });
    const devidas = faturas.filter((f) => f.account.creditCard && this.pagavel(f, f.account.creditCard, hoje));
    if (!devidas.length) return [];
    const ultimoMes = devidas.reduce((ultimo, f) => f.mesReferencia > ultimo ? f.mesReferencia : ultimo, devidas[0]!.mesReferencia);
    const restantePorFatura = saldosJaCalculados ?? (await carregarFaturasCaixa(tx, userId, hoje, ultimoMes)).restantePorFatura;
    const totalDe = await this.totais(devidas.map((f) => f.id), tx);
    return devidas.map((f) => {
      const totalCentavos = totalDe(f.id);
      const restanteCentavos = restantePorFatura.get(f.id);
      return {
        invoiceId: f.id, conta: f.account.nome, mesReferencia: f.mesReferencia,
        dataVencimento: paraDataISO(f.dataVencimento), totalCentavos, status: f.status,
        ...(restanteCentavos !== undefined && restanteCentavos !== totalCentavos && { restanteCentavos }),
      };
    });
  }

  async detalhar(id: string): Promise<FaturaDetalhe> {
    const userId = await usuarioAtualId(this.prisma);
    const fatura = await this.prisma.invoice.findFirst({
      where: { id, account: { userId } },
      include: {
        transactions: {
          where: { OR: [GASTOS_DA_FATURA, PAGAMENTOS_DA_FATURA] },
          orderBy: [{ dataCompra: "asc" }, { createdAt: "asc" }],
        },
      },
    });
    if (!fatura) throw new NotFoundException("fatura não encontrada");
    const { transactions, ...dados } = fatura;
    const itens = transactions.filter((t) => t.tipo === "gasto");
    const totalCentavos = itens.reduce((soma, t) => soma + t.valorCentavos, 0);
    const { restantePorFatura } = await this.prisma.$transaction((tx) =>
      carregarFaturasCaixa(tx, userId, this.relogio.hoje(), fatura.mesReferencia), { isolationLevel: "RepeatableRead" });
    return {
      ...paraFaturaResposta(dados, totalCentavos),
      restanteCentavos: restantePorFatura.get(id) ?? totalCentavos,
      itens: itens.map(paraLancamentoResposta),
      pagamentos: transactions.filter((t) => t.tipo === "transferencia").map(paraLancamentoResposta),
    };
  }

  /** Registra uma liquidação integral ou parcial. Um pagamento futuro precisa de confirmação posterior. */
  async pagar(invoiceId: string, dados: FaturaPagar): Promise<FaturaDetalhe> {
    const userId = await usuarioAtualId(this.prisma);
    const hoje = this.relogio.hoje();
    const data = paraDate(dados.data);
    const status = statusPelaData(dados.data, hoje);

    await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM invoices WHERE id = ${invoiceId} FOR UPDATE`;
      const fatura = await tx.invoice.findFirst({
        where: { id: invoiceId, account: { userId } },
        include: {
          account: { select: { creditCard: true } },
          transactions: { where: PAGAMENTOS_DA_FATURA },
        },
      });
      if (!fatura) throw new NotFoundException("fatura não encontrada");
      const origem = await buscarContaAtiva(tx, userId, dados.contaOrigemId);
      if (origem.tipo === "cartao") throw new BadRequestException("a conta de origem do pagamento não pode ser um cartão");
      // Faturas antigas podiam ficar pagas antecipadamente, ainda com transferência programada.
      const programados = fatura.transactions.filter((t) => t.status === "prevista");
      if (!programados.length) this.garantirNaoPaga(fatura);
      if (fatura.account.creditCard && !this.pagavel({ ...fatura, status: "aberta" }, fatura.account.creditCard)) {
        throw new ConflictException("Só é possível pagar a fatura fechada ou a do ciclo atual");
      }
      const total = await tx.transaction.aggregate({ where: { invoiceId, ...GASTOS_DA_FATURA }, _sum: { valorCentavos: true } });
      const bruto = total._sum.valorCentavos ?? 0;
      const pagos = fatura.transactions.filter((t) => t.status === "confirmada")
        .reduce((soma, t) => soma + t.valorCentavos, 0);
      const { restantePorFatura } = await carregarFaturasCaixa(tx, userId, hoje, fatura.mesReferencia);
      const restante = restantePorFatura.get(invoiceId) ?? bruto - pagos;
      if (restante <= 0) throw new BadRequestException(`Fatura de ${mesLegivel(fatura.mesReferencia)} não tem valor a pagar`);

      const valorCentavos = dados.valorCentavos ?? restante;
      const agendado = programados.find((t) =>
        +t.dataCompra === +data && t.accountId === origem.id && t.valorCentavos === valorCentavos);
      const reservado = programados.reduce((soma, t) => soma + t.valorCentavos, 0);
      if (valorCentavos <= 0 || valorCentavos + reservado - (agendado?.valorCentavos ?? 0) > restante) {
        throw new ConflictException("o pagamento excede o valor restante da fatura, incluindo os agendamentos");
      }
      if (agendado && status === "confirmada") {
        await tx.transaction.update({ where: { id: agendado.id }, data: { status, realizadoEm: data } });
      } else if (!agendado) {
        await tx.transaction.create({
          data: {
            userId, accountId: origem.id, contaDestinoId: fatura.accountId, invoiceId,
            tipo: "transferencia", valorCentavos,
            descricao: `Pagamento da fatura ${mesLegivel(fatura.mesReferencia)}`,
            dataCompra: data, mesCompetencia: mesDe(dados.data), status, origem: "web",
            realizadoEm: status === "confirmada" ? data : null,
          },
        });
      }
      await tx.invoice.update({
        where: { id: invoiceId },
        data: {
          status: status === "confirmada" && valorCentavos === restante
            ? "paga" : this.statusPeloFechamento(paraDataISO(fatura.dataFechamento)),
        },
      });
    });
    return this.detalhar(invoiceId);
  }

  /** Cancela registros de pagamento manuais. Os movimentos da instituição permanecem preservados. */
  async cancelarPagamento(invoiceId: string): Promise<FaturaDetalhe> {
    const userId = await usuarioAtualId(this.prisma);
    await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM invoices WHERE id = ${invoiceId} FOR UPDATE`;
      const fatura = await tx.invoice.findFirst({ where: { id: invoiceId, account: { userId } } });
      if (!fatura) throw new NotFoundException("fatura não encontrada");
      const desfeitos = await tx.transaction.updateMany({
        where: { invoiceId, ...PAGAMENTOS_DA_FATURA, origem: { not: "pluggy" } },
        data: { status: "cancelada" },
      });
      if (desfeitos.count === 0) {
        throw new ConflictException(fatura.status === "paga"
          ? "A fatura não tem pagamento manual para cancelar"
          : `Fatura de ${mesLegivel(fatura.mesReferencia)} não está paga`);
      }
      if (!fatura.conciliacaoMotivo) {
        await tx.invoice.update({
          where: { id: invoiceId }, data: { status: this.statusPeloFechamento(paraDataISO(fatura.dataFechamento)) },
        });
      }
    });
    return this.detalhar(invoiceId);
  }

  private statusPeloFechamento(dataFechamento: DataISO): "aberta" | "fechada" {
    return compararDatas(dataFechamento, this.relogio.hoje()) < 0 ? "fechada" : "aberta";
  }

  /** Não paga e no ciclo atual ou anterior; uma `aberta` antiga (job ainda não a fechou) também conta. */
  private pagavel(fatura: Pick<Invoice, "status" | "mesReferencia">, dias: DiasCartao, hoje = this.relogio.hoje()): boolean {
    return fatura.status !== "paga" && fatura.mesReferencia <= mesReferenciaDaCompra(hoje, dias);
  }

  private async totais(invoiceIds: string[], tx: Prisma.TransactionClient = this.prisma): Promise<(id: string) => number> {
    const totais = await tx.transaction.groupBy({
      by: ["invoiceId"],
      where: { invoiceId: { in: invoiceIds }, ...GASTOS_DA_FATURA },
      _sum: { valorCentavos: true },
    });
    return (id) => totais.find((t) => t.invoiceId === id)?._sum.valorCentavos ?? 0;
  }
}
