import { dataNoMes, mesReferenciaDaCompra, ocorrenciasNoPeriodo } from "@financeiro/shared";
import type { DataISO, Mes } from "@financeiro/shared";
import type { Prisma } from "../../generated/prisma/client";
import { paraDataISO } from "../transactions/datas";

/** Projeta ocorrências sem criar lançamentos; linhas existentes ocupam o mês mesmo canceladas. */
export async function projetarRecorrencias(
  tx: Prisma.TransactionClient,
  userId: string,
  hoje: DataISO,
  ate: Mes,
): Promise<{ data: DataISO; tipo: "receita" | "gasto"; centavos: number }[]> {
  const recorrencias = await tx.recurrence.findMany({
    where: { userId, status: "ativa", account: { ativo: true } },
    include: { account: { include: { creditCard: true } }, category: true },
  });
  const resultado: { data: DataISO; tipo: "receita" | "gasto"; centavos: number }[] = [];
  for (const r of recorrencias) {
    const ocorrencias = ocorrenciasNoPeriodo({ diaDoMes: r.diaDoMes, inicio: paraDataISO(r.inicio), fim: r.fim && paraDataISO(r.fim), intervaloMeses: r.intervaloMeses }, hoje.slice(0, 7), ate);
    if (!ocorrencias.length) continue;
    const existentes = await tx.transaction.findMany({
      where: { recurrenceId: r.id, dataCompra: { gte: new Date(`${ocorrencias[0]!.mesCompetencia}-01`) } },
      select: { dataCompra: true },
    });
    const meses = new Set(existentes.map((x) => paraDataISO(x.dataCompra).slice(0, 7)));
    for (const o of ocorrencias) {
      if (meses.has(o.mesCompetencia)) continue;
      let data = o.data;
      if (r.account.creditCard) {
        const referencia = mesReferenciaDaCompra(o.data, r.account.creditCard);
        const fatura = await tx.invoice.findUnique({ where: { accountId_mesReferencia: { accountId: r.accountId, mesReferencia: referencia } }, select: { status: true, dataVencimento: true } });
        if (fatura?.status === "paga") continue;
        data = fatura ? paraDataISO(fatura.dataVencimento) : dataNoMes(referencia, r.account.creditCard.diaVencimento);
      }
      resultado.push({ data, tipo: r.category.tipo, centavos: r.valorCentavos });
    }
  }
  return resultado.sort((a, b) => a.data.localeCompare(b.data));
}
