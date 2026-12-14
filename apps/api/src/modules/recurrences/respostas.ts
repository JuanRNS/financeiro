import type { DataISO, TipoCategoria } from "@financeiro/shared";
import type { Category, Prisma, Recurrence } from "../../generated/prisma/client";
import type { ContaComCartao } from "../transactions/contas";
import { paraDataISO } from "../transactions/datas";

export const COM_CONTA_E_CATEGORIA = { account: { include: { creditCard: true } }, category: true } satisfies Prisma.RecurrenceInclude;

export type RecorrenciaCompleta = Recurrence & { account: ContaComCartao; category: Category };

export type RecorrenciaResposta = Omit<Recurrence, "inicio" | "fim"> & { tipo: TipoCategoria; inicio: DataISO; fim: DataISO | null };

export function paraRecorrenciaResposta(recorrencia: RecorrenciaCompleta): RecorrenciaResposta {
  const { account, category, inicio, fim, ...dados } = recorrencia;
  return { ...dados, tipo: category.tipo, inicio: paraDataISO(inicio), fim: fim && paraDataISO(fim) };
}
