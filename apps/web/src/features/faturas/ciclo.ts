import { hojeSP, mesReferenciaDaCompra } from "@financeiro/shared";
import type { DataISO, DiasCartao } from "@financeiro/shared";
import type { Fatura } from "@/lib/tipos";

/** Mesma regra da API (`InvoicesService.pagavel`): não paga e do ciclo atual (o que receberia uma compra de hoje) ou anterior. */
export function faturaPagavel(fatura: Pick<Fatura, "status" | "mesReferencia">, dias: DiasCartao, hoje: DataISO = hojeSP()): boolean {
  return fatura.status !== "paga" && fatura.mesReferencia <= mesReferenciaDaCompra(hoje, dias);
}
