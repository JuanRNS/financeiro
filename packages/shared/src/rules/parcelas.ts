import { somarMeses } from "../dates";
import type { DataISO, DiasCartao, ParcelaPlanejada } from "../types";
import { mesReferenciaDaCompra } from "./fatura";

/** Divide o total em n parcelas de floor(total/n); a diferença inteira vai para a primeira. */
export function dividirParcelas(totalCentavos: number, n: number): number[] {
  if (!Number.isInteger(n) || n < 1) throw new Error("Quantidade de parcelas inválida");
  if (!Number.isInteger(totalCentavos) || totalCentavos <= 0) throw new Error("Total em centavos inválido");
  const base = Math.floor(totalCentavos / n);
  return Array.from({ length: n }, (_, i) => (i === 0 ? totalCentavos - base * (n - 1) : base));
}

export function planejarParcelas(e: {
  totalCentavos: number;
  qtdParcelas: number;
  parcelasPagas: number;
  dataCompra: DataISO;
  hoje: DataISO;
  dias: DiasCartao;
}): ParcelaPlanejada[] {
  if (!Number.isInteger(e.qtdParcelas) || e.qtdParcelas < 1) throw new Error("Quantidade de parcelas inválida");
  if (!Number.isInteger(e.parcelasPagas) || e.parcelasPagas < 0) throw new Error("Parcelas pagas inválidas");
  if (e.parcelasPagas >= e.qtdParcelas) throw new Error("Parcelas pagas deve ser menor que a quantidade de parcelas");

  const primeiraFatura = mesReferenciaDaCompra(e.parcelasPagas === 0 ? e.dataCompra : e.hoje, e.dias);
  return dividirParcelas(e.totalCentavos, e.qtdParcelas)
    .slice(e.parcelasPagas)
    .map((valorCentavos, i) => ({
      numero: e.parcelasPagas + i + 1,
      valorCentavos,
      mesReferencia: somarMeses(primeiraFatura, i),
    }));
}
