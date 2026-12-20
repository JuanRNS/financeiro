import { BadGatewayException, BadRequestException, ConflictException, Injectable } from "@nestjs/common";
import { contratoCreditoSchema } from "@financeiro/shared";
import type { SincronizacaoCredito } from "@financeiro/shared";
import { usuarioAtualId } from "../../common/current-user";
import { PrismaService } from "../../common/prisma.service";
import type { Prisma } from "../../generated/prisma/client";
import { identificarInstituicao, itensConfigurados } from "../pluggy/itens-configurados";
import { PluggyClient, PluggyErro } from "../pluggy/pluggy.client";
import type { PluggyConta, PluggyContrato, PluggyFatura } from "../pluggy/pluggy.tipos";
import { dadosDoContrato } from "./loans.service";

function centavos(valor: number | null | undefined): number | null {
  return valor == null ? null : Math.round(valor * 100);
}

function dataISO(data: string | null | undefined): string | null {
  return data?.slice(0, 10) || null;
}

function diaMaisFrequente(datas: string[]): number | undefined {
  const freq = new Map<number, number>();
  for (const data of datas) {
    const dia = Number(data.slice(8, 10));
    if (dia >= 1 && dia <= 31) freq.set(dia, (freq.get(dia) ?? 0) + 1);
  }
  return [...freq.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
}

function ciclo(faturas: PluggyFatura[], proximoVencimento: string | null | undefined) {
  const recentes = [...faturas].sort((a, b) => (b.dueDate ?? "").localeCompare(a.dueDate ?? "")).slice(0, 12);
  const vencimentos = recentes.flatMap((fatura) => fatura.dueDate ? [fatura.dueDate] : []);
  const fechamentos = recentes.flatMap((fatura) => fatura.billClosingDate ? [fatura.billClosingDate] : []);
  return {
    diaFechamento: diaMaisFrequente(fechamentos),
    diaVencimento: diaMaisFrequente(vencimentos) ?? diaMaisFrequente(proximoVencimento ? [proximoVencimento] : []),
  };
}

function prepararContrato(contrato: PluggyContrato, instituicao: string) {
  const tipo = contrato.kind === "LOAN" ? "emprestimo" : contrato.kind === "FINANCING" ? "financiamento" : "outro";
  if (contrato.currencyCode !== "BRL") throw new BadGatewayException(`contrato com moeda não suportada em ${instituicao}`);
  const validado = contratoCreditoSchema.safeParse({
    instituicao, descricao: contrato.productName, tipo,
    valorContratadoCentavos: centavos(contrato.contractAmount),
    saldoDevedorCentavos: centavos(contrato.payments?.contractOutstandingBalance),
    proximaParcelaCentavos: centavos(contrato.nextInstallmentAmount),
    dataContrato: dataISO(contrato.contractDate),
    dataVencimento: dataISO(contrato.dueDate),
    dataQuitacao: dataISO(contrato.settlementDate),
  });
  if (!validado.success) throw new BadGatewayException(`dados de contrato inválidos em ${instituicao}`);
  return { pluggyId: contrato.id, dados: dadosDoContrato(validado.data) };
}

function prepararCartao(conta: PluggyConta, instituicao: string, nome: string, faturas: PluggyFatura[]) {
  const flexivel = conta.creditData?.isLimitFlexible === true;
  const limite = flexivel ? null : centavos(conta.creditData?.creditLimit);
  if (conta.currencyCode !== "BRL" || (!flexivel && (limite === null || limite < 0 || limite > 2_147_483_647))) {
    throw new BadGatewayException(`limite de cartão inválido em ${instituicao}`);
  }
  return { nome, pluggyId: conta.id, limite, ...ciclo(faturas, conta.creditData?.balanceDueDate) };
}

type Cartao = ReturnType<typeof prepararCartao>;

async function salvarCartao(tx: Prisma.TransactionClient, userId: string, cartao: Cartao) {
  const vinculado = await tx.creditCard.findUnique({
    where: { pluggyId: cartao.pluggyId },
    select: { accountId: true, account: { select: { userId: true } } },
  });
  if (vinculado) {
    if (vinculado.account.userId !== userId) throw new ConflictException("cartão vinculado a outra conta");
    await tx.creditCard.update({ where: { accountId: vinculado.accountId }, data: { limite: cartao.limite } });
    return;
  }

  const existente = await tx.account.findUnique({
    where: { userId_nome: { userId, nome: cartao.nome } },
    select: { id: true, creditCard: { select: { pluggyId: true } } },
  });
  if (existente) {
    if (!existente.creditCard || existente.creditCard.pluggyId) throw new ConflictException(`já existe uma conta com o nome ${cartao.nome}`);
    await tx.creditCard.update({
      where: { accountId: existente.id },
      data: { pluggyId: cartao.pluggyId, limite: cartao.limite },
    });
    return;
  }

  const { diaFechamento, diaVencimento, pluggyId, limite } = cartao;
  if (!diaFechamento || !diaVencimento) throw new BadGatewayException(`histórico de faturas insuficiente para cadastrar ${cartao.nome}`);
  await tx.account.create({
    data: {
      userId, nome: cartao.nome, tipo: "cartao",
      creditCard: { create: { pluggyId, limite, diaFechamento, diaVencimento } },
    },
  });
}

@Injectable()
export class SincronizacaoCreditoService {
  constructor(private readonly prisma: PrismaService) {}

  async executar(): Promise<SincronizacaoCredito> {
    const clientId = process.env.PLUGGY_CLIENT_ID?.trim();
    const clientSecret = process.env.PLUGGY_CLIENT_SECRET?.trim();
    if (!clientId || !clientSecret) throw new BadRequestException("configure as credenciais da Pluggy");

    const userId = await usuarioAtualId(this.prisma);
    const itens = await itensConfigurados(this.prisma, userId);
    if (!itens.size) throw new BadRequestException("conecte um banco antes de sincronizar");
    const pluggy = new PluggyClient({ clientId, clientSecret });
    const cartoes: Cartao[] = [];
    const contratos = new Map<string, ReturnType<typeof dadosDoContrato>>();

    const instituicoesSincronizadas = new Set<string>();
    const motivosConexoesIgnoradas = { semContas: 0, semInstituicao: 0, repetidas: 0 };
    try {
      for (const [itemId, apelido] of itens) {
        const contas = await pluggy.contas(itemId);
        if (!contas.length) {
          motivosConexoesIgnoradas.semContas++;
          continue;
        }
        const instituicao = identificarInstituicao(contas) ?? apelido;
        if (!instituicao) {
          motivosConexoesIgnoradas.semInstituicao++;
          continue;
        }
        const chaveInstituicao = instituicao.toLocaleLowerCase("pt-BR");
        if (instituicoesSincronizadas.has(chaveInstituicao)) {
          motivosConexoesIgnoradas.repetidas++;
          continue;
        }
        instituicoesSincronizadas.add(chaveInstituicao);

        for (const contrato of await pluggy.contratos(itemId)) {
          const { pluggyId, dados } = prepararContrato(contrato, instituicao);
          contratos.set(pluggyId, dados);
        }

        const creditos = contas.filter((conta) => conta.type === "CREDIT" && conta.subtype === "CREDIT_CARD");
        for (const conta of creditos) {
          const nome = creditos.length === 1 ? `Cartão ${instituicao}` : `Cartão ${instituicao} (${conta.number?.slice(-4) || conta.id.slice(-6)})`;
          cartoes.push(prepararCartao(conta, instituicao, nome, await pluggy.faturas(conta.id)));
        }
      }
    } catch (erro) {
      if (erro instanceof PluggyErro) throw new BadGatewayException("a Pluggy não retornou os dados de crédito esperados");
      throw erro;
    }

    await this.prisma.$transaction(async (tx) => {
      // Serializa importações deste usuário, inclusive se a API rodar em mais de um processo.
      await tx.$queryRaw`SELECT id FROM users WHERE id = ${userId} FOR UPDATE`;
      for (const cartao of cartoes) await salvarCartao(tx, userId, cartao);
      for (const [pluggyId, dados] of contratos) {
        await tx.loan.upsert({
          where: { userId_pluggyId: { userId, pluggyId } },
          create: { userId, pluggyId, ...dados },
          update: dados,
        });
      }
    });

    const { semContas, semInstituicao, repetidas } = motivosConexoesIgnoradas;
    return {
      cartoes: cartoes.length,
      contratos: contratos.size,
      conexoesIgnoradas: semContas + semInstituicao + repetidas,
      motivosConexoesIgnoradas,
    };
  }
}
