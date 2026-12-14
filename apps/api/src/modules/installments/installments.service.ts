import { BadRequestException, ConflictException, Injectable, NotFoundException } from "@nestjs/common";
import { mesReferenciaDaCompra, planejarParcelas } from "@financeiro/shared";
import type { Origem, ParcelamentoCriar } from "@financeiro/shared";
import { usuarioAtualId } from "../../common/current-user";
import { PrismaService } from "../../common/prisma.service";
import { Relogio } from "../../common/relogio";
import type { CreditCard, Prisma } from "../../generated/prisma/client";
import { buscarContaAtiva } from "../transactions/contas";
import { paraDate } from "../transactions/datas";
import { InvoicesService } from "../transactions/invoices.service";
import { paraParcelamentoResposta } from "./respostas";
import type { ParcelamentoResposta } from "./respostas";

const COM_PARCELAS = { transactions: { orderBy: { parcelaNumero: "asc" } } } satisfies Prisma.InstallmentPurchaseInclude;

@Injectable()
export class InstallmentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly faturas: InvoicesService,
    private readonly relogio: Relogio,
  ) {}

  async listar(): Promise<ParcelamentoResposta[]> {
    const userId = await usuarioAtualId(this.prisma);
    const compras = await this.prisma.installmentPurchase.findMany({
      where: { userId },
      include: COM_PARCELAS,
      orderBy: [{ dataCompra: "desc" }, { createdAt: "desc" }],
    });
    return compras.map(paraParcelamentoResposta);
  }

  async detalhar(id: string): Promise<ParcelamentoResposta> {
    const userId = await usuarioAtualId(this.prisma);
    const compra = await this.prisma.installmentPurchase.findFirst({ where: { id, userId }, include: COM_PARCELAS });
    if (!compra) throw new NotFoundException("parcelamento não encontrado");
    return paraParcelamentoResposta(compra);
  }

  /** Compra-mãe + uma parcela por fatura consecutiva; parcela em fatura já fechada nasce `confirmada`. */
  async criar(input: ParcelamentoCriar, origem: Origem): Promise<ParcelamentoResposta> {
    const userId = await usuarioAtualId(this.prisma);
    const conta = await buscarContaAtiva(this.prisma, userId, input.accountId);
    if (conta.tipo !== "cartao" || !conta.creditCard) throw new BadRequestException("parcelamento só é permitido em cartão");
    const categoria = await this.prisma.category.findFirst({ where: { id: input.categoryId, userId }, select: { tipo: true } });
    if (!categoria) throw new NotFoundException("categoria não encontrada");
    if (categoria.tipo !== "gasto") throw new BadRequestException("parcelamento exige categoria de gasto");
    const plano = planejarParcelas({
      totalCentavos: input.totalCentavos,
      qtdParcelas: input.qtdParcelas,
      parcelasPagas: input.parcelasPagas,
      dataCompra: input.dataCompra,
      hoje: this.relogio.hoje(),
      dias: conta.creditCard,
    });
    const id = await this.prisma.$transaction(async (tx) => {
      const compra = await tx.installmentPurchase.create({
        data: {
          userId,
          accountId: conta.id,
          categoryId: input.categoryId,
          descricao: input.descricao,
          valorTotalCentavos: input.totalCentavos,
          qtdParcelas: input.qtdParcelas,
          parcelasPagas: input.parcelasPagas,
          dataCompra: paraDate(input.dataCompra),
        },
      });
      const linhas: Prisma.TransactionCreateManyInput[] = [];
      for (const parcela of plano) {
        const fatura = await this.faturas.buscarOuCriar(tx, conta.id, parcela.mesReferencia);
        this.faturas.garantirNaoPaga(fatura);
        linhas.push({
          userId,
          accountId: conta.id,
          categoryId: input.categoryId,
          invoiceId: fatura.id,
          installmentPurchaseId: compra.id,
          parcelaNumero: parcela.numero,
          tipo: "gasto",
          valorCentavos: parcela.valorCentavos,
          descricao: `${input.descricao} (${parcela.numero}/${input.qtdParcelas})`,
          dataCompra: paraDate(input.dataCompra),
          mesCompetencia: fatura.mesReferencia,
          status: fatura.status === "aberta" ? "prevista" : "confirmada",
          origem,
        });
      }
      await tx.transaction.createMany({ data: linhas });
      return compra.id;
    });
    return this.detalhar(id);
  }

  /** Move as parcelas escolhidas para a fatura aberta atual (onde cairia uma compra feita hoje). */
  async antecipar(id: string, parcelaIds: string[]): Promise<ParcelamentoResposta> {
    const compra = await this.buscarAtiva(id, "antecipado");
    await this.prisma.$transaction(async (tx) => {
      // Tocar a compra condicionada a `ativa` trava a linha: um cancelamento concorrente espera ou vence aqui.
      const travadas = await tx.installmentPurchase.updateMany({ where: { id, status: "ativa" }, data: { updatedAt: new Date() } });
      if (travadas.count === 0) throw new ConflictException("parcelamento não está mais ativo e não pode ser antecipado");
      const ids = [...new Set(parcelaIds)];
      const parcelas = await tx.transaction.findMany({ where: { id: { in: ids }, installmentPurchaseId: id }, include: { invoice: true } });
      if (parcelas.length !== ids.length) throw new NotFoundException("parcela não encontrada neste parcelamento");
      for (const parcela of parcelas) {
        if (parcela.status === "cancelada") throw new ConflictException(`a parcela ${parcela.parcelaNumero} está cancelada`);
        if (parcela.invoice?.status !== "aberta") {
          throw new ConflictException(`a parcela ${parcela.parcelaNumero} está em fatura fechada ou paga e não pode ser antecipada`);
        }
      }
      const destino = await this.faturas.buscarOuCriar(tx, compra.accountId, mesReferenciaDaCompra(this.relogio.hoje(), compra.cartao));
      this.faturas.garantirNaoPaga(destino);
      await tx.transaction.updateMany({ where: { id: { in: ids } }, data: { invoiceId: destino.id, mesCompetencia: destino.mesReferencia } });
    });
    return this.detalhar(id);
  }

  /** Parcelas em fatura aberta viram `cancelada`; as de faturas fechadas ou pagas permanecem. */
  async cancelar(id: string): Promise<ParcelamentoResposta> {
    await this.buscarAtiva(id, "cancelado");
    await this.prisma.$transaction(async (tx) => {
      // A condição no update impede dois cancelamentos concorrentes.
      const marcadas = await tx.installmentPurchase.updateMany({ where: { id, status: "ativa" }, data: { status: "cancelada" } });
      if (marcadas.count === 0) throw new ConflictException("parcelamento já cancelado ou quitado");
      await tx.transaction.updateMany({
        where: { installmentPurchaseId: id, status: { not: "cancelada" }, invoice: { status: "aberta" } },
        data: { status: "cancelada" },
      });
    });
    return this.detalhar(id);
  }

  private async buscarAtiva(id: string, acao: string): Promise<{ accountId: string; cartao: CreditCard }> {
    const userId = await usuarioAtualId(this.prisma);
    const compra = await this.prisma.installmentPurchase.findFirst({ where: { id, userId }, include: { account: { include: { creditCard: true } } } });
    if (!compra) throw new NotFoundException("parcelamento não encontrado");
    if (compra.status !== "ativa") throw new ConflictException(`parcelamento com status ${compra.status} não pode ser ${acao}`);
    if (!compra.account.creditCard) throw new Error(`parcelamento ${id} em conta sem cartão`);
    return { accountId: compra.accountId, cartao: compra.account.creditCard };
  }
}
