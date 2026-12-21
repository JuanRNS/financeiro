import { BadGatewayException, Injectable, NotFoundException, ServiceUnavailableException } from "@nestjs/common";
import type { ExtratoCartao } from "@financeiro/shared";
import { z } from "zod";
import { usuarioAtualId } from "../../common/current-user";
import { PrismaService } from "../../common/prisma.service";
import { Relogio } from "../../common/relogio";
import { itensDesativados } from "../pluggy/itens-configurados";
import { PluggyClient, PluggyErro } from "../pluggy/pluggy.client";

const dataISO = z.iso.date();
const moedaISO = z.string().regex(/^[A-Z]{3}$/);

@Injectable()
export class ExtratoCartaoService {
  constructor(private readonly prisma: PrismaService, private readonly relogio: Relogio) {}

  async consultar(id: string): Promise<ExtratoCartao> {
    const userId = await usuarioAtualId(this.prisma);
    const conta = await this.prisma.account.findFirst({
      where: { id, userId, creditCard: { pluggyId: { not: null } } },
      select: { nome: true, creditCard: { select: { pluggyId: true } } },
    });
    const pluggyId = conta?.creditCard?.pluggyId;
    if (!conta || !pluggyId) throw new NotFoundException("extrato do cartão não disponível");

    const clientId = process.env.PLUGGY_CLIENT_ID?.trim();
    const clientSecret = process.env.PLUGGY_CLIENT_SECRET?.trim();
    if (!clientId || !clientSecret) throw new ServiceUnavailableException("credenciais da Pluggy não configuradas");

    const hoje = this.relogio.hoje();
    const inicio = new Date(hoje);
    inicio.setUTCDate(inicio.getUTCDate() - 59);
    const desde = inicio.toISOString().slice(0, 10);
    const pluggy = new PluggyClient({ clientId, clientSecret });

    try {
      const desativados = await itensDesativados(this.prisma, userId);
      if (desativados.size && desativados.has(await pluggy.itemDaConta(pluggyId))) {
        throw new ServiceUnavailableException("a conexão Pluggy deste cartão está desativada");
      }
      // O cliente reutiliza a chave gerada na primeira chamada.
      const faturas = await pluggy.faturas(pluggyId);
      const transacoes = await pluggy.transacoes(pluggyId, desde);

      const faturasExibidas: ExtratoCartao["faturas"] = [];
      for (const fatura of faturas) {
        const vencimento = dataISO.safeParse(fatura.dueDate?.slice(0, 10));
        const fechamento = dataISO.safeParse(fatura.billClosingDate?.slice(0, 10));
        const moeda = moedaISO.safeParse(fatura.totalAmountCurrencyCode);
        if (!fatura.id || !vencimento.success || !moeda.success || fatura.totalAmount == null) continue;
        faturasExibidas.push({
          id: fatura.id, vencimento: vencimento.data, fechamento: fechamento.data ?? null,
          totalCentavos: Math.round(fatura.totalAmount * 100), moeda: moeda.data,
        });
      }

      const gastos: ExtratoCartao["gastos"] = [];
      for (const transacao of transacoes) {
        if (transacao.type !== "DEBIT" || transacao.amount <= 0 || transacao.operationType === "PAGAMENTO_FATURA") continue;
        if (transacao.status !== "POSTED" && transacao.status !== "PENDING") continue;
        const data = dataISO.safeParse(transacao.date.slice(0, 10));
        const moeda = moedaISO.safeParse(transacao.currencyCode);
        if (!data.success || !moeda.success || data.data < desde || data.data > hoje) continue;
        gastos.push({
          id: transacao.id, data: data.data, descricao: transacao.description ?? null, pendente: transacao.status === "PENDING",
          valorCentavos: Math.round((transacao.amountInAccountCurrency ?? transacao.amount) * 100),
          moeda: transacao.amountInAccountCurrency == null ? moeda.data : "BRL",
        });
      }

      return {
        nome: conta.nome,
        desde,
        faturas: faturasExibidas.sort((a, b) => b.vencimento.localeCompare(a.vencimento)),
        gastos: gastos.sort((a, b) => b.data.localeCompare(a.data)),
      };
    } catch (erro) {
      if (erro instanceof PluggyErro) throw new BadGatewayException("não foi possível consultar o extrato na Pluggy");
      throw erro;
    }
  }
}
