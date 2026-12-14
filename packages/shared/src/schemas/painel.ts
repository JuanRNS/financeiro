import type { StatusFatura } from "../enums";
import type { DataISO, Mes } from "../types";

/** Painel do mês: totais por competência, sem cancelados e sem transferências. */
export interface PainelMes {
  mes: Mes;
  receitas: { previstasCentavos: number; recebidasCentavos: number };
  gastos: { previstosCentavos: number; confirmadosCentavos: number };
  /** Parte dos gastos que vem de parcelamentos (já incluída em `gastos`). */
  parcelasDoMesCentavos: number;
  /** Parte dos gastos que vem de recorrências (já incluída em `gastos`). */
  recorrenciasDoMesCentavos: number;
  faturasAbertas: {
    invoiceId: string;
    conta: string;
    mesReferencia: Mes;
    dataVencimento: DataISO;
    totalCentavos: number;
    status: StatusFatura;
  }[];
  gastosPorCategoria: { categoria: string; cor: string; totalCentavos: number }[];
  /** Receitas (previstas + recebidas) menos gastos (previstos + confirmados). */
  saldoProjetadoCentavos: number;
}
