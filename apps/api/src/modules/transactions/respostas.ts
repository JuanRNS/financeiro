import type { DataISO } from "@financeiro/shared";
import type { Invoice, Transaction } from "../../generated/prisma/client";
import { paraDataISO } from "./datas";

export type LancamentoResposta = Omit<Transaction, "dataCompra"> & { dataCompra: DataISO };

export type FaturaResposta = Omit<Invoice, "dataFechamento" | "dataVencimento"> & {
  dataFechamento: DataISO;
  dataVencimento: DataISO;
  totalCentavos: number;
};

export type FaturaDetalhe = FaturaResposta & { itens: LancamentoResposta[]; pagamentos: LancamentoResposta[]; restanteCentavos: number };

export function paraLancamentoResposta(lancamento: Transaction): LancamentoResposta {
  return { ...lancamento, dataCompra: paraDataISO(lancamento.dataCompra) };
}

export function paraFaturaResposta(fatura: Invoice, totalCentavos: number): FaturaResposta {
  return {
    ...fatura,
    dataFechamento: paraDataISO(fatura.dataFechamento),
    dataVencimento: paraDataISO(fatura.dataVencimento),
    totalCentavos,
  };
}
