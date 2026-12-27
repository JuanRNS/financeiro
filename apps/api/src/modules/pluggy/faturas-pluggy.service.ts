import { centavosPluggy } from "./centavos-pluggy";
import { Injectable, Logger } from "@nestjs/common";
import type { ConsultaFaturasPluggy, FaturasPluggy } from "@financeiro/shared";
import { z } from "zod";
import { usuarioAtualId } from "../../common/current-user";
import { PrismaService } from "../../common/prisma.service";
import { Relogio } from "../../common/relogio";
import { paraDataISO, paraDate } from "../transactions/datas";
import { itensDesativados } from "./itens-configurados";
import { PluggyClient, PluggyErro } from "./pluggy.client";
import type { PluggyFatura } from "./pluggy.tipos";
import { MOTIVO_CONCILIACAO_TRIPLA } from "./pagamento-fatura-conciliacao";
import { pagamentosCompartilhados, pagamentosNosCiclos, situacaoPagamento, valorPagoDaFatura } from "./pagamentos-fatura-pluggy";

const dataISO = z.iso.date();

function normalizarFatura(fatura: PluggyFatura, hoje: string, idsCompartilhados: ReadonlySet<string>) {
  const id = fatura.id;
  const vencimento = dataISO.safeParse(fatura.dueDate?.slice(0, 10)).data;
  const fechamento = dataISO.safeParse(fatura.billClosingDate?.slice(0, 10)).data;
  if (!id || !vencimento || fatura.totalAmount == null || fatura.totalAmountCurrencyCode !== "BRL") return null;
  // Quando não há data de fechamento, só usa o registro do banco a partir do vencimento.
  if ((fechamento ?? vencimento) > hoje || (fechamento && fechamento > vencimento)) return null;

  const totalCentavos = centavosPluggy(fatura.totalAmount);
  if (totalCentavos < -2_147_483_648 || totalCentavos > 2_147_483_647) return null;
  const pagoCentavos = valorPagoDaFatura(fatura, hoje, idsCompartilhados);
  return { pluggyId: id, vencimento: paraDate(vencimento), fechamento: fechamento ? paraDate(fechamento) : null, totalCentavos,
    ...(pagoCentavos !== undefined && { pagoCentavos }) };
}

@Injectable()
export class FaturasPluggyService {
  private readonly logger = new Logger(FaturasPluggyService.name);
  private emExecucao: Promise<ConsultaFaturasPluggy> | null = null;

  constructor(private readonly prisma: PrismaService, private readonly relogio: Relogio) {}

  async listar(): Promise<FaturasPluggy> {
    const userId = await usuarioAtualId(this.prisma);
    const cartoes = await this.prisma.creditCard.findMany({
      where: { pluggyId: { not: null }, account: { userId, ativo: true, oculta: false } },
      select: {
        accountId: true,
        account: { select: {
          nome: true,
          invoices: {
            where: { status: "paga", conciliacaoMotivo: MOTIVO_CONCILIACAO_TRIPLA,
              conciliacaoDebitoId: { not: null }, conciliacaoCreditoId: { not: null } },
            select: { dataVencimento: true, dataFechamento: true },
          },
        } },
        pluggyFaturasConsultadasEm: true,
        pluggyBills: { orderBy: { vencimento: "desc" } },
      },
      orderBy: { account: { nome: "asc" } },
    });

    return { cartoes: cartoes.map((cartao) => ({
      id: cartao.accountId,
      nome: cartao.account.nome,
      consultadoEm: cartao.pluggyFaturasConsultadasEm?.toISOString() ?? null,
      faturas: cartao.pluggyBills.map((fatura) => {
        const situacao = situacaoPagamento(fatura.totalCentavos, fatura.pagoCentavos);
        const conciliada = situacao !== "paga" && fatura.totalCentavos > 0 && fatura.fechamento &&
          cartao.pluggyBills.filter((b) => +b.vencimento === +fatura.vencimento).length === 1 &&
          cartao.account.invoices.some((i) =>
            +i.dataVencimento === +fatura.vencimento && +i.dataFechamento === +fatura.fechamento!);
        return {
          id: fatura.pluggyId, vencimento: paraDataISO(fatura.vencimento),
          fechamento: fatura.fechamento ? paraDataISO(fatura.fechamento) : null,
          totalCentavos: fatura.totalCentavos,
          situacaoPagamento: conciliada ? "paga" : situacao,
          ...(conciliada ? { fontePagamento: "conciliacao_pluggy" as const }
            : situacao !== "sem_confirmacao" ? { fontePagamento: "fatura_pluggy" as const } : {}),
        };
      }),
    })) };
  }

  consultar(): Promise<ConsultaFaturasPluggy> {
    this.emExecucao ??= this.executar().finally(() => { this.emExecucao = null; });
    return this.emExecucao;
  }

  private async executar(): Promise<ConsultaFaturasPluggy> {
    const resultado: ConsultaFaturasPluggy = { consultados: 0, faturas: 0, falhas: 0 };
    const clientId = process.env.PLUGGY_CLIENT_ID?.trim();
    const clientSecret = process.env.PLUGGY_CLIENT_SECRET?.trim();
    if (!clientId || !clientSecret) return resultado;

    const userId = await usuarioAtualId(this.prisma);
    const desativados = await itensDesativados(this.prisma, userId);
    const cartoes = await this.prisma.creditCard.findMany({
      where: { pluggyId: { not: null }, account: { userId, ativo: true, oculta: false } },
      select: { accountId: true, pluggyId: true },
    });
    const pluggy = new PluggyClient({ clientId, clientSecret });
    const hoje = this.relogio.hoje();

    for (const { accountId, pluggyId } of cartoes) {
      if (!pluggyId) continue;
      try {
        if (desativados.size && desativados.has(await pluggy.itemDaConta(pluggyId))) continue;
        const retornadas = pagamentosNosCiclos(await pluggy.faturas(pluggyId), hoje);
        const compartilhados = pagamentosCompartilhados(retornadas);
        const faturas = new Map(
          retornadas.flatMap((fatura) => {
            const dados = normalizarFatura(fatura, hoje, compartilhados);
            return dados ? [[dados.pluggyId, dados] as const] : [];
          }),
        );
        const salvo = await this.prisma.$transaction(async (tx) => {
          const atualizado = await tx.creditCard.updateMany({
            where: { accountId, pluggyId, account: { ativo: true } },
            data: { pluggyFaturasConsultadasEm: new Date() },
          });
          if (!atualizado.count) return false;
          for (const dados of faturas.values()) {
            await tx.pluggyBill.upsert({
              where: { accountId_pluggyId: { accountId, pluggyId: dados.pluggyId } },
              create: { accountId, ...dados },
              update: dados,
            });
          }
          return true;
        });
        if (salvo) {
          resultado.consultados++;
          resultado.faturas += faturas.size;
        }
      } catch (erro) {
        resultado.falhas++;
        this.logger.warn(erro instanceof PluggyErro && erro.status
          ? `Consulta de faturas na Pluggy falhou (HTTP ${erro.status})`
          : "Consulta de faturas na Pluggy falhou");
      }
    }
    return resultado;
  }
}
