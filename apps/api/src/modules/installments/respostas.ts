import type { DataISO } from "@financeiro/shared";
import type { InstallmentPurchase, Transaction } from "../../generated/prisma/client";
import { paraDataISO } from "../transactions/datas";

export type Parcela = Pick<Transaction, "id" | "valorCentavos" | "mesCompetencia" | "status"> & { numero: number; invoiceId: string };

export type ParcelamentoResposta = Omit<InstallmentPurchase, "dataCompra"> & { dataCompra: DataISO; parcelas: Parcela[] };

/** Linhas de parcelamento sempre têm número e fatura; a ausência indica dado corrompido. */
function paraParcela(linha: Transaction): Parcela {
  if (linha.parcelaNumero === null || linha.invoiceId === null) throw new Error(`parcela ${linha.id} sem número ou fatura`);
  const { id, valorCentavos, mesCompetencia, status } = linha;
  return { id, numero: linha.parcelaNumero, valorCentavos, mesCompetencia, status, invoiceId: linha.invoiceId };
}

export function paraParcelamentoResposta(compra: InstallmentPurchase & { transactions: Transaction[] }): ParcelamentoResposta {
  const { transactions, ...dados } = compra;
  return { ...dados, dataCompra: paraDataISO(compra.dataCompra), parcelas: transactions.map(paraParcela) };
}
