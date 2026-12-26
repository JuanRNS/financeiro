import type { StatusFatura } from "../enums";
import type { DataISO, Mes } from "../types";

export interface ContaDisponibilidade {
  id: string;
  nome: string;
  saldoCentavos: number | null;
  atualizadoEm: string | null;
  situacao: "disponivel" | "desatualizada" | "indisponivel" | "desconectada";
}

export type LimitacaoCaixa =
  | "sem_contas_elegiveis"
  | "saldo_incompleto"
  | "saldo_desatualizado"
  | "sincronizacoes_diferentes"
  | "historico_insuficiente"
  | "confirmacoes_sem_evidencia"
  | "movimentos_em_revisao";

export interface CaixaMes {
  periodo: "historico" | "atual" | "futuro";
  saldoInicialCentavos: number | null;
  saldoBancarioAtualCentavos: number | null;
  /** Referência da disponibilidade consolidada. Cada conta conserva o carimbo próprio. */
  saldoBancarioAtualizadoEm: string | null;
  receitasRecebidasCentavos: number;
  receitasPendentesCentavos: number;
  despesasPagasCentavos: number;
  despesasPendentesCentavos: number;
  despesasVencidasCentavos: number;
  resultadoRealizadoCentavos: number;
  saldoFinalCentavos: number | null;
  saldoTransportadoCentavos: number | null;
  insuficienciaCentavos: number | null;
  contas: ContaDisponibilidade[];
  limitacoes: LimitacaoCaixa[];
}

/** Painel do mês com totais por competência e projeção de caixa. */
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
    restanteCentavos?: number;
    status: StatusFatura;
  }[];
  gastosPorCategoria: { categoria: string; cor: string; totalCentavos: number }[];
  caixa: CaixaMes;
  /** Saldo final projetado. Para meses encerrados, o saldo final histórico quando conhecido. */
  saldoProjetadoCentavos: number | null;
}
