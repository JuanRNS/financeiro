import { TZDate } from "@date-fns/tz";
import type { DataISO, Mes } from "./types";

const FUSO = "America/Sao_Paulo";

const dois = (n: number): string => String(n).padStart(2, "0");

/** Data de hoje em São Paulo, independente do fuso do servidor. */
export function hojeSP(agora: Date = new Date()): DataISO {
  const d = new TZDate(agora, FUSO);
  return `${d.getFullYear()}-${dois(d.getMonth() + 1)}-${dois(d.getDate())}`;
}

export function mesDe(data: DataISO): Mes {
  return data.slice(0, 7);
}

function partesDoMes(mes: Mes): [number, number] {
  return [Number(mes.slice(0, 4)), Number(mes.slice(5, 7))];
}

export function somarMeses(mes: Mes, n: number): Mes {
  const [ano, m] = partesDoMes(mes);
  const indice = ano * 12 + (m - 1) + n;
  return `${Math.floor(indice / 12)}-${dois((indice % 12) + 1)}`;
}

/** Dia `dia` do mês, limitado ao último dia do mês. */
export function dataNoMes(mes: Mes, dia: number): DataISO {
  const [ano, m] = partesDoMes(mes);
  const ultimoDia = new Date(Date.UTC(ano, m, 0)).getUTCDate();
  return `${mes}-${dois(Math.min(dia, ultimoDia))}`;
}

export function compararDatas(a: DataISO, b: DataISO): number {
  return a < b ? -1 : a > b ? 1 : 0;
}
