import { BadRequestException, Injectable, NotFoundException } from "@nestjs/common";
import type { ContaAtualizar, ContaCriar, TipoTransacao } from "@financeiro/shared";
import { usuarioAtualId } from "../../common/current-user";
import { PrismaService } from "../../common/prisma.service";
import { paraContaResposta } from "./conta-resposta";
import type { ContaComCartao, ContaResposta } from "./conta-resposta";

const COM_CARTAO = { creditCard: true } as const;

@Injectable()
export class AccountsService {
  constructor(private readonly prisma: PrismaService) {}

  async listar(opcoes?: { saldo: "local" }): Promise<ContaResposta[]> {
    const userId = await usuarioAtualId(this.prisma);
    const contas = await this.prisma.account.findMany({ where: { userId, oculta: false }, include: COM_CARTAO, orderBy: { createdAt: "asc" } });
    return Promise.all(contas.map((conta) => this.responder(conta, opcoes?.saldo === "local")));
  }

  async criar(dados: ContaCriar): Promise<ContaResposta> {
    const userId = await usuarioAtualId(this.prisma);
    const { cartao } = dados;
    // A escrita aninhada cria conta e cartão na mesma transação.
    const conta = await this.prisma.account.create({
      data: {
        userId,
        nome: dados.nome,
        tipo: dados.tipo,
        saldoInicial: dados.saldoInicialCentavos,
        ...(cartao && {
          creditCard: {
            create: { diaFechamento: cartao.diaFechamento, diaVencimento: cartao.diaVencimento, limite: cartao.limiteCentavos },
          },
        }),
      },
      include: COM_CARTAO,
    });
    return this.responder(conta);
  }

  async atualizar(id: string, dados: ContaAtualizar): Promise<ContaResposta> {
    const userId = await usuarioAtualId(this.prisma);
    const existente = await this.prisma.account.findFirst({ where: { id, userId }, select: { tipo: true } });
    if (!existente) throw new NotFoundException("conta não encontrada");
    const { cartao } = dados;
    if (cartao && existente.tipo !== "cartao") throw new BadRequestException("só contas do tipo cartão têm dados de cartão");
    if (dados.saldoInicialCentavos !== undefined && existente.tipo === "cartao") {
      throw new BadRequestException("Cartão não tem saldo inicial");
    }
    const conta = await this.prisma.account.update({
      where: { id },
      data: {
        ...(dados.nome !== undefined && { nome: dados.nome }),
        ...(dados.ativo !== undefined && { ativo: dados.ativo }),
        ...(dados.saldoInicialCentavos !== undefined && { saldoInicial: dados.saldoInicialCentavos }),
        ...(cartao && {
          creditCard: {
            update: {
              ...(cartao.diaFechamento !== undefined && { diaFechamento: cartao.diaFechamento }),
              ...(cartao.diaVencimento !== undefined && { diaVencimento: cartao.diaVencimento }),
              ...(cartao.limiteCentavos !== undefined && { limite: cartao.limiteCentavos }),
            },
          },
        }),
      },
      include: COM_CARTAO,
    });
    return this.responder(conta);
  }

  async saldoCentavos(accountId: string): Promise<number | undefined> {
    const conta = await this.prisma.account.findUnique({
      where: { id: accountId }, select: { pluggyContaId: true, saldoPluggyCentavos: true, saldoInicial: true },
    });
    if (!conta) throw new NotFoundException("conta não encontrada");
    return conta.pluggyContaId ? conta.saldoPluggyCentavos ?? undefined : this.saldoLocal(accountId, conta.saldoInicial);
  }

  private async saldoLocal(accountId: string, saldoInicial: number): Promise<number> {
    const [saidasEReceitas, entradas] = await Promise.all([
      this.prisma.transaction.groupBy({
        by: ["tipo"],
        where: { accountId, status: "confirmada" },
        _sum: { valorCentavos: true },
      }),
      this.prisma.transaction.aggregate({
        where: { contaDestinoId: accountId, tipo: "transferencia", status: "confirmada" },
        _sum: { valorCentavos: true },
      }),
    ]);
    const soma = (tipo: TipoTransacao): number => saidasEReceitas.find((g) => g.tipo === tipo)?._sum.valorCentavos ?? 0;
    return saldoInicial + soma("receita") - soma("gasto") - soma("transferencia") + (entradas._sum.valorCentavos ?? 0);
  }

  private async responder(conta: ContaComCartao, saldoLocal = false): Promise<ContaResposta> {
    if (conta.tipo === "cartao") return paraContaResposta(conta, undefined);
    const saldo = !saldoLocal && conta.pluggyContaId
      ? conta.saldoPluggyCentavos ?? undefined
      : await this.saldoLocal(conta.id, conta.saldoInicial);
    return paraContaResposta(conta, saldo, saldoLocal);
  }
}
