import { BadRequestException, ConflictException, Injectable, NotFoundException } from "@nestjs/common";
import { mesCompetencia, mesDe } from "@financeiro/shared";
import type { DataISO, LancamentoAtualizar, LancamentoCriar, Mes, Origem, TipoCategoria } from "@financeiro/shared";
import { usuarioAtualId } from "../../common/current-user";
import { PrismaService } from "../../common/prisma.service";
import { Relogio } from "../../common/relogio";
import type { Invoice, Prisma, Transaction } from "../../generated/prisma/client";
import { buscarContaAtiva } from "./contas";
import type { ContaComCartao } from "./contas";
import { paraDate, statusPelaData } from "./datas";
import { InvoicesService } from "./invoices.service";

export interface FiltroLancamentos {
  mes?: Mes | undefined;
  accountId?: string | undefined;
}

@Injectable()
export class TransactionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly faturas: InvoicesService,
    private readonly relogio: Relogio,
  ) {}

  /** Mês padrão = mês atual; com `accountId`, inclui as transferências que entram na conta. */
  async listar(filtro: FiltroLancamentos): Promise<Transaction[]> {
    const userId = await usuarioAtualId(this.prisma);
    const { accountId } = filtro;
    return this.prisma.transaction.findMany({
      where: {
        userId,
        account: { oculta: false },
        NOT: { contaDestino: { oculta: true } },
        mesCompetencia: filtro.mes ?? mesDe(this.relogio.hoje()),
        ...(accountId !== undefined && { OR: [{ accountId }, { contaDestinoId: accountId }] }),
      },
      orderBy: [{ dataCompra: "desc" }, { createdAt: "desc" }],
    });
  }

  /** Lançamento à vista; no cartão entra na fatura da data da compra, mesmo que já esteja fechada. */
  async criar(input: LancamentoCriar, origem: Origem): Promise<Transaction> {
    const userId = await usuarioAtualId(this.prisma);
    const conta = await buscarContaAtiva(this.prisma, userId, input.accountId);
    const base = {
      userId,
      accountId: conta.id,
      tipo: input.tipo,
      valorCentavos: input.valorCentavos,
      descricao: input.descricao,
      dataCompra: paraDate(input.dataCompra),
      status: statusPelaData(input.dataCompra, this.relogio.hoje()),
      origem,
    };
    if (input.tipo === "transferencia") {
      const destino = await buscarContaAtiva(this.prisma, userId, input.contaDestinoId);
      if (conta.tipo === "cartao" || destino.tipo === "cartao") {
        throw new BadRequestException("Use o pagamento de fatura para transferir para cartão");
      }
      return this.prisma.transaction.create({
        data: { ...base, contaDestinoId: destino.id, mesCompetencia: mesDe(input.dataCompra) },
      });
    }
    await this.garantirCategoria(userId, input.categoryId, input.tipo);
    const categoryId = input.categoryId;
    if (conta.tipo !== "cartao") {
      return this.prisma.transaction.create({
        data: { ...base, categoryId, mesCompetencia: mesDe(input.dataCompra),
          realizadoEm: base.status === "confirmada" ? base.dataCompra : null },
      });
    }
    if (input.tipo === "receita") throw new BadRequestException("cartão não aceita receita: estornos ficam fora do MVP");
    return this.prisma.$transaction(async (tx) => {
      const fatura = await this.faturaDaCompra(tx, conta, input.dataCompra);
      return tx.transaction.create({ data: { ...base, categoryId, invoiceId: fatura.id, mesCompetencia: fatura.mesReferencia } });
    });
  }

  /** Mudar a data recalcula status, competência e, no cartão, a fatura. */
  async atualizar(id: string, dados: LancamentoAtualizar): Promise<Transaction> {
    const userId = await usuarioAtualId(this.prisma);
    const atual = await this.buscarEditavel(userId, id);
    if (atual.origem === "pluggy" &&
        ((dados.dataCompra !== undefined && +paraDate(dados.dataCompra) !== +atual.dataCompra) ||
         (dados.valorCentavos !== undefined && dados.valorCentavos !== atual.valorCentavos))) {
      throw new ConflictException("data e valor de um movimento bancário são originais da instituição");
    }
    if (dados.categoryId !== undefined) {
      if (atual.tipo === "transferencia") throw new BadRequestException("transferência não tem categoria");
      await this.garantirCategoria(userId, dados.categoryId, atual.tipo);
    }
    const campos = {
      ...(dados.categoryId !== undefined && { categoryId: dados.categoryId }),
      ...(dados.valorCentavos !== undefined && { valorCentavos: dados.valorCentavos }),
      ...(dados.descricao !== undefined && { descricao: dados.descricao }),
    };
    const { dataCompra } = dados;
    if (dataCompra === undefined || atual.origem === "pluggy") return this.prisma.transaction.update({ where: { id }, data: campos });
    const comData = { ...campos, dataCompra: paraDate(dataCompra), status: statusPelaData(dataCompra, this.relogio.hoje()) };
    if (atual.account.tipo !== "cartao") {
      return this.prisma.transaction.update({
        where: { id },
        data: { ...comData, mesCompetencia: mesDe(dataCompra),
          realizadoEm: atual.tipo !== "transferencia" && comData.status === "confirmada" ? comData.dataCompra : null },
      });
    }
    return this.prisma.$transaction(async (tx) => {
      const fatura = await this.faturaDaCompra(tx, atual.account, dataCompra);
      return tx.transaction.update({ where: { id }, data: { ...comData, invoiceId: fatura.id, mesCompetencia: fatura.mesReferencia } });
    });
  }

  async cancelar(id: string): Promise<Transaction> {
    const userId = await usuarioAtualId(this.prisma);
    await this.buscarEditavel(userId, id);
    return this.prisma.transaction.update({ where: { id }, data: { status: "cancelada" } });
  }

  private async buscarEditavel(userId: string, id: string): Promise<Transaction & { account: ContaComCartao }> {
    const lancamento = await this.prisma.transaction.findFirst({
      where: { id, userId },
      include: {
        invoice: true, account: { include: { creditCard: true } },
        liquidacoes: { select: { id: true }, take: 1 }, liquidacaoBancaria: { select: { id: true } },
      },
    });
    if (!lancamento) throw new NotFoundException("lançamento não encontrado");
    if (lancamento.liquidacoes.length || lancamento.liquidacaoBancaria) {
      throw new ConflictException("lançamento com liquidação vinculada");
    }
    if (lancamento.installmentPurchaseId !== null) throw new ConflictException("Altere pelo parcelamento");
    if (lancamento.recurrenceId !== null) throw new ConflictException("Altere pela recorrência");
    if (lancamento.status === "cancelada") throw new ConflictException("lançamento cancelado não pode ser alterado");
    if (lancamento.invoice && lancamento.invoice.status !== "aberta") {
      throw new ConflictException("lançamento em fatura fechada ou paga não pode ser alterado nem cancelado");
    }
    const { liquidacoes: _liquidacoes, liquidacaoBancaria: _liquidacaoBancaria, ...editavel } = lancamento;
    return editavel;
  }

  private async faturaDaCompra(tx: Prisma.TransactionClient, conta: ContaComCartao, dataCompra: DataISO): Promise<Invoice> {
    const fatura = await this.faturas.buscarOuCriar(tx, conta.id, mesCompetencia(conta.tipo, dataCompra, conta.creditCard ?? undefined));
    this.faturas.garantirNaoPaga(fatura);
    return fatura;
  }

  private async garantirCategoria(userId: string, categoryId: string, tipo: TipoCategoria): Promise<void> {
    const categoria = await this.prisma.category.findFirst({ where: { id: categoryId, userId }, select: { tipo: true } });
    if (!categoria) throw new NotFoundException("categoria não encontrada");
    if (categoria.tipo !== tipo) {
      throw new BadRequestException(`a categoria é de ${categoria.tipo} e o lançamento é de ${tipo}`);
    }
  }
}
