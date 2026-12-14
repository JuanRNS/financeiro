import { compararDatas } from "@financeiro/shared";
import type { DataISO } from "@financeiro/shared";

// Colunas @db.Date chegam do Prisma como meia-noite UTC; a conversão fica só na fronteira.
export const paraDate = (data: DataISO): Date => new Date(data);

export const paraDataISO = (data: Date): DataISO => data.toISOString().slice(0, 10);

/** Lançamento com data futura fica `prevista`; hoje ou passado, `confirmada`. */
export const statusPelaData = (data: DataISO, hoje: DataISO): "prevista" | "confirmada" =>
  compararDatas(data, hoje) > 0 ? "prevista" : "confirmada";
