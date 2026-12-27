import { mesDe, somarMeses } from "@financeiro/shared";
import type { DataISO, Mes } from "@financeiro/shared";
import type { Prisma } from "../../generated/prisma/client";
import { paraDataISO, paraDate } from "./datas";

type ParcelaDeCaixa = { data: DataISO; tipo: "gasto"; centavos: number };
type Pagamento = {
  id: string;
  invoiceId: string | null;
  externalId: string | null;
  accountId: string;
  contaDestinoId: string | null;
  origem: "bot" | "web" | "pluggy";
  status: "prevista" | "confirmada" | "cancelada";
  dataCompra: Date;
  realizadoEm: Date | null;
  updatedAt: Date;
  valorCentavos: number;
};

const camposPagamento = {
  id: true, invoiceId: true, externalId: true, accountId: true, contaDestinoId: true, origem: true,
  status: true, dataCompra: true, realizadoEm: true, updatedAt: true, valorCentavos: true,
} as const;

const somarPagamentos = (lista: Pagamento[]) => lista.reduce((total, p) => total + p.valorCentavos, 0);
const dataDoPagamento = (p: Pagamento) => paraDataISO(p.realizadoEm ?? p.dataCompra);

export async function carregarFaturasCaixa(tx: Prisma.TransactionClient, userId: string, hoje: DataISO, ate: Mes) {
  const limite = paraDate(`${somarMeses(ate, 1)}-01`);
  const pagamentos = { tipo: "transferencia", status: { not: "cancelada" }, account: { oculta: false } } as const;
  const cartoes = await tx.creditCard.findMany({
    where: { account: { userId, oculta: false } },
    select: {
      accountId: true,
      pluggyBills: { where: { vencimento: { lt: limite } } },
      account: {
        select: {
          invoices: {
            where: { OR: [{ dataVencimento: { lt: limite } }, { transactions: { some: { ...pagamentos, dataCompra: { lt: limite } } } }] },
            include: { transactions: {
              where: { OR: [{ tipo: "gasto", status: { not: "cancelada" } }, pagamentos] },
              select: { ...camposPagamento, tipo: true },
            } },
          },
          transfersIn: {
            where: { userId, ...pagamentos, origem: "pluggy", status: "confirmada" },
            select: camposPagamento,
          },
        },
      },
    },
  });
  const pendencias: ParcelaDeCaixa[] = [];
  const movimentosManuais: (ParcelaDeCaixa & { accountId: string; registradoEm: Date })[] = [];
  const restantePorFatura = new Map<string, number>();
  let emRevisao = false;

  for (const cartao of cartoes) {
    const locais = cartao.account.invoices;
    const paresUsados = new Set<string>();
    const faturaPorDebito = new Map(locais.flatMap((l) =>
      l.conciliacaoDebitoId ? [[l.conciliacaoDebitoId, l.id] as const] : []));
    const vencimentos = new Set([
      ...locais.map((l) => paraDataISO(l.dataVencimento)),
      ...cartao.pluggyBills.map((b) => paraDataISO(b.vencimento)),
    ]);
    for (const data of vencimentos) {
      const oficiais = cartao.pluggyBills.filter((b) => paraDataISO(b.vencimento) === data);
      const faturas = locais.filter((l) => paraDataISO(l.dataVencimento) === data);
      const [banco] = oficiais;
      const [local] = faturas;
      if (oficiais.length > 1 || faturas.length > 1) {
        emRevisao = true;
        continue;
      }
      const mesmoCiclo = !local || !banco?.fechamento || +banco.fechamento === +local.dataFechamento;
      if (!mesmoCiclo) emRevisao = true;
      const detalhes = local?.transactions.filter((p) => p.tipo === "gasto") ?? [];
      const totalLocal = detalhes.reduce((total, p) => total + p.valorCentavos, 0);
      const total = Math.max(0, banco?.totalCentavos ?? totalLocal);
      const comVinculo = local?.transactions.filter((p) =>
        p.tipo === "transferencia" && p.valorCentavos > 0 && p.contaDestinoId === cartao.accountId) ?? [];
      const agendados = comVinculo.filter((p) => p.status === "prevista").sort((a, b) => +a.dataCompra - +b.dataCompra);
      const liquidados = comVinculo.filter((p) => p.status === "confirmada" && dataDoPagamento(p) <= hoje);
      const debitados = new Map<string, Pagamento>(liquidados.filter((p) => p.origem === "pluggy").map((p) => [p.id, p]));
      if (local?.conciliacaoDebitoId) {
        const bancoConfirmado = cartao.account.transfersIn.find((p) => p.externalId === local.conciliacaoDebitoId);
        if (bancoConfirmado && dataDoPagamento(bancoConfirmado) <= hoje) debitados.set(bancoConfirmado.id, bancoConfirmado);
      }

      const manuais: Pagamento[] = [];
      for (const manual of liquidados.filter((p) => p.origem !== "pluggy")) {
        const pares = cartao.account.transfersIn.filter((p) =>
          p.accountId === manual.accountId && p.valorCentavos === manual.valorCentavos &&
          dataDoPagamento(p) === dataDoPagamento(manual) &&
          (!p.invoiceId || p.invoiceId === local?.id) &&
          (!p.externalId || !faturaPorDebito.has(p.externalId) || faturaPorDebito.get(p.externalId) === local?.id));
        if (pares.length === 0) {
          manuais.push(manual);
        } else if (pares.length === 1 && pares[0] && !paresUsados.has(pares[0].id)) {
          // Paga no banco e registrada manualmente no mesmo dia. Só o débito aparece no caixa.
          debitados.set(pares[0].id, pares[0]);
          paresUsados.add(pares[0].id);
        } else {
          emRevisao = true;
        }
      }
      for (const manual of manuais) {
        movimentosManuais.push({ data: dataDoPagamento(manual), tipo: "gasto", centavos: manual.valorCentavos,
          accountId: manual.accountId, registradoEm: manual.updatedAt });
      }

      const pagoBanco = Math.max(0, banco?.pagoCentavos ?? 0);
      const pagoIdentificado = mesmoCiclo ? somarPagamentos([...debitados.values(), ...manuais]) : 0;
      // O agregado Pluggy pode incluir os mesmos débitos identificados, então não é somado a eles.
      const quitadaLocal = mesmoCiclo && local?.status === "paga" && agendados.length === 0;
      const pago = Math.max(pagoBanco, pagoIdentificado, quitadaLocal ? total : 0);
      if (banco && (pagoBanco > somarPagamentos([...debitados.values()]) || totalLocal > total)) emRevisao = true;
      let restante = Math.max(0, total - pago);
      if (local && mesmoCiclo) restantePorFatura.set(local.id, restante);

      // Faturas de meses encerrados continuam na consulta do próprio ciclo e na lista de faturas.
      // O caixa atual e futuro só projeta faturas com vencimento a partir do mês atual.
      if (mesDe(data) < mesDe(hoje)) continue;
      for (const programado of mesmoCiclo ? agendados : []) {
        const centavos = Math.min(restante, programado.valorCentavos);
        const prevista = paraDataISO(programado.dataCompra);
        if (centavos) pendencias.push({ data: prevista < data ? prevista : data, tipo: "gasto", centavos });
        restante -= centavos;
      }
      if (restante) pendencias.push({ data, tipo: "gasto", centavos: restante });
    }
  }
  return { pendencias, movimentosManuais, emRevisao, restantePorFatura };
}
