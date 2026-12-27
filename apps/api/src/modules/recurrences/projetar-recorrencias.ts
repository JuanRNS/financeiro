import { datasDaFatura, mesDe, mesReferenciaDaCompra, ocorrenciasNoPeriodo } from "@financeiro/shared";
import type { DataISO, Mes } from "@financeiro/shared";
import type { Prisma } from "../../generated/prisma/client";
import { paraDataISO, paraDate } from "../transactions/datas";

type OcorrenciaProjetada = { data: DataISO; tipo: "receita" | "gasto"; centavos: number };

/** Projeta em leitura as ocorrências que o job ainda não materializou. */
export async function projetarRecorrencias(
  tx: Prisma.TransactionClient, userId: string, hoje: DataISO, ate: Mes,
): Promise<OcorrenciaProjetada[]> {
  const atual = mesDe(hoje);
  const recorrencias = await tx.recurrence.findMany({
    where: { userId, status: "ativa", account: { ativo: true, oculta: false, tipo: { in: ["corrente", "cartao"] } } },
    include: {
      category: { select: { tipo: true } },
      transactions: { where: { dataCompra: { gte: paraDate(`${atual}-01`) } }, select: { dataCompra: true } },
      account: { select: {
        creditCard: true,
        invoices: {
          where: { mesReferencia: { gte: atual, lte: ate } },
          select: { mesReferencia: true, status: true, dataVencimento: true },
        },
      } },
    },
  });
  const resultado: OcorrenciaProjetada[] = [];
  for (const r of recorrencias) {
    const datas = ocorrenciasNoPeriodo({
      diaDoMes: r.diaDoMes, inicio: paraDataISO(r.inicio), fim: r.fim && paraDataISO(r.fim), intervaloMeses: r.intervaloMeses,
    }, atual, ate);
    const mesesOcupados = new Set(r.transactions.map((x) => mesDe(paraDataISO(x.dataCompra))));
    const faturas = new Map(r.account.invoices.map((f) => [f.mesReferencia, f]));
    for (const o of datas) {
      if (mesesOcupados.has(o.mesCompetencia)) continue;
      let data = o.data;
      if (r.account.creditCard) {
        const referencia = mesReferenciaDaCompra(o.data, r.account.creditCard);
        if (referencia > ate) continue;
        const fatura = faturas.get(referencia);
        if (fatura?.status === "paga") continue;
        data = fatura ? paraDataISO(fatura.dataVencimento) : datasDaFatura(referencia, r.account.creditCard).dataVencimento;
      }
      resultado.push({ data, tipo: r.category.tipo, centavos: r.valorCentavos });
    }
  }
  return resultado;
}
