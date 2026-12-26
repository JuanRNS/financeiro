import type { CaixaMes, LimitacaoCaixa } from "@financeiro/shared";

export const PERIODOS: Record<CaixaMes["periodo"], string> = {
  historico: "Histórico",
  atual: "Mês atual",
  futuro: "Futuro",
};

export const SITUACOES: Record<CaixaMes["contas"][number]["situacao"], { rotulo: string; variante: "default" | "secondary" | "outline" | "destructive" }> = {
  disponivel: { rotulo: "Disponível", variante: "default" },
  desatualizada: { rotulo: "Saldo desatualizado", variante: "secondary" },
  indisponivel: { rotulo: "Indisponível", variante: "outline" },
  desconectada: { rotulo: "Desconectada", variante: "outline" },
};

export const LIMITACOES: Record<LimitacaoCaixa, string> = {
  sem_contas_elegiveis: "Nenhuma conta elegível para calcular o caixa.",
  saldo_incompleto: "Faltam saldos de uma ou mais contas.",
  saldo_desatualizado: "Há saldo de conta desatualizado.",
  sincronizacoes_diferentes: "As contas foram atualizadas em momentos diferentes.",
  historico_insuficiente: "O histórico disponível não cobre todo o período.",
  confirmacoes_sem_evidencia: "Há movimentos confirmados sem evidência bancária.",
  movimentos_em_revisao: "Há movimentos aguardando revisão.",
};

export function indicadoresCaixa(caixa: CaixaMes) {
  return [
    ["Saldo inicial", caixa.saldoInicialCentavos],
    ["Receitas recebidas", caixa.receitasRecebidasCentavos],
    ["Receitas pendentes", caixa.receitasPendentesCentavos],
    ["Despesas pagas", caixa.despesasPagasCentavos],
    ["Despesas pendentes", caixa.despesasPendentesCentavos],
    ["Despesas vencidas", caixa.despesasVencidasCentavos],
    ["Resultado realizado", caixa.resultadoRealizadoCentavos],
    ["Saldo final", caixa.saldoFinalCentavos],
    ["Saldo transportado", caixa.saldoTransportadoCentavos],
    ["Insuficiência", caixa.insuficienciaCentavos],
  ] as const;
}
