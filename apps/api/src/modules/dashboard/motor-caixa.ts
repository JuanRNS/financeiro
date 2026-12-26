import type { CaixaMes, ContaDisponibilidade, DataISO, LimitacaoCaixa, Mes } from "@financeiro/shared";

export type FluxoCaixa = { data: DataISO; tipo: "receita" | "gasto"; centavos: number };

export interface CalcularCaixaEntrada {
  mes: Mes;
  hoje: DataISO;
  disponibilidade: {
    saldoCentavos: number | null;
    atualizadoEm: string | null;
    contas: ContaDisponibilidade[];
  };
  saldoInicialHistoricoCentavos: number | null;
  saldoFinalHistoricoCentavos: number | null;
  movimentos: FluxoCaixa[];
  pendencias: FluxoCaixa[];
  limitacoes: LimitacaoCaixa[];
}

const inicioMes = (mes: Mes): DataISO => `${mes}-01`;
const fimMes = (mes: Mes): DataISO => {
  const [ano, numeroMes] = mes.split("-").map(Number);
  return `${mes}-${String(new Date(Date.UTC(ano, numeroMes, 0)).getUTCDate()).padStart(2, "0")}`;
};

function inteiroSeguro(valor: number, nome: string): number {
  if (!Number.isSafeInteger(valor)) throw new RangeError(`${nome} deve ser um inteiro seguro em centavos`);
  return valor;
}

function somar(a: number, b: number): number {
  const resultado = a + b;
  if (!Number.isSafeInteger(resultado)) throw new RangeError("Soma de centavos excede o limite de inteiro seguro");
  return resultado;
}

function conferirFluxos(fluxos: FluxoCaixa[], nome: string): void {
  for (const fluxo of fluxos) inteiroSeguro(fluxo.centavos, `${nome}.centavos`);
}

function totais(fluxos: FluxoCaixa[]): { receitas: number; gastos: number; resultado: number } {
  let receitas = 0;
  let gastos = 0;
  for (const fluxo of fluxos) {
    if (fluxo.tipo === "receita") receitas = somar(receitas, fluxo.centavos);
    else gastos = somar(gastos, fluxo.centavos);
  }
  return { receitas, gastos, resultado: somar(receitas, -gastos) };
}

/** Calcula um mês de caixa sem inferir classificação contábil ou bancária. */
export function calcularCaixa(entrada: CalcularCaixaEntrada): CaixaMes {
  const { mes, hoje, disponibilidade, movimentos, pendencias } = entrada;
  conferirFluxos(movimentos, "movimentos");
  conferirFluxos(pendencias, "pendencias");
  if (disponibilidade.saldoCentavos !== null) inteiroSeguro(disponibilidade.saldoCentavos, "disponibilidade.saldoCentavos");
  for (const saldo of [entrada.saldoInicialHistoricoCentavos, entrada.saldoFinalHistoricoCentavos]) {
    if (saldo !== null) inteiroSeguro(saldo, "saldoHistoricoCentavos");
  }

  const atual = mes === hoje.slice(0, 7);
  const historico = mes < hoje.slice(0, 7);
  const periodo: CaixaMes["periodo"] = historico ? "historico" : atual ? "atual" : "futuro";
  const primeiro = inicioMes(mes);
  const ultimo = fimMes(mes);
  const movimentosDoMes = movimentos.filter((f) => f.data >= primeiro && f.data <= ultimo && f.data <= hoje);
  // No mês atual, pendências vencidas seguem no caixa; em meses futuros só se reporta o mês pedido.
  const pendenciasDoMes = historico ? [] : pendencias.filter((f) => atual
    ? f.data <= ultimo
    : f.data >= primeiro && f.data <= ultimo);
  const realizados = totais(movimentosDoMes);
  const previstas = totais(pendenciasDoMes);
  const vencidas = atual ? pendenciasDoMes
    .filter((f) => f.tipo === "gasto" && f.data < hoje)
    .reduce((s, f) => somar(s, f.centavos), 0) : 0;

  const saldoInicialCentavos = historico || atual
    ? entrada.saldoInicialHistoricoCentavos
    : disponibilidade.saldoCentavos !== null
      ? somar(disponibilidade.saldoCentavos, fluxoProjetadoAte(entrada, fimMes(mesAnterior(mes))))
      : entrada.saldoInicialHistoricoCentavos;
  const saldoFinalCentavos = historico
    ? entrada.saldoFinalHistoricoCentavos
    : atual
      ? disponibilidade.saldoCentavos === null ? null : somar(
        disponibilidade.saldoCentavos,
        fluxoProjetadoEntre(entrada, null, ultimo),
      )
      : saldoInicialCentavos === null ? null : somar(
        saldoInicialCentavos,
        fluxoProjetadoEntre(entrada, fimMes(mesAnterior(mes)), ultimo),
      );
  const saldoTransportadoCentavos = historico ? entrada.saldoFinalHistoricoCentavos : saldoFinalCentavos;

  return {
    periodo,
    saldoInicialCentavos,
    saldoBancarioAtualCentavos: atual ? disponibilidade.saldoCentavos : null,
    saldoBancarioAtualizadoEm: atual ? disponibilidade.atualizadoEm : null,
    receitasRecebidasCentavos: realizados.receitas,
    receitasPendentesCentavos: previstas.receitas,
    despesasPagasCentavos: realizados.gastos,
    despesasPendentesCentavos: previstas.gastos,
    despesasVencidasCentavos: vencidas,
    resultadoRealizadoCentavos: realizados.resultado,
    saldoFinalCentavos,
    saldoTransportadoCentavos,
    insuficienciaCentavos: saldoFinalCentavos !== null && saldoFinalCentavos < 0 ? -saldoFinalCentavos : null,
    contas: atual ? disponibilidade.contas : [],
    limitacoes: [...entrada.limitacoes],
  };
}

function mesAnterior(mes: Mes): Mes {
  const [ano, numeroMes] = mes.split("-").map(Number);
  const data = new Date(Date.UTC(ano, numeroMes - 2, 1));
  return `${data.getUTCFullYear()}-${String(data.getUTCMonth() + 1).padStart(2, "0")}`;
}

/** Fluxos posteriores ao saldo de referência, limitados por data e aplicados uma única vez. */
function fluxoProjetadoEntre(entrada: CalcularCaixaEntrada, depoisDe: DataISO | null, ate: DataISO): number {
  const { movimentos, pendencias, hoje } = entrada;
  const noIntervalo = (data: DataISO) => data <= ate && (depoisDe === null || data > depoisDe);
  const movimentosProjetados = totais(movimentos.filter((f) => f.data > hoje && noIntervalo(f.data))).resultado;
  const pendenciasProjetadas = totais(pendencias.filter((f) => noIntervalo(f.data))).resultado;
  return somar(movimentosProjetados, pendenciasProjetadas);
}

function fluxoProjetadoAte(entrada: CalcularCaixaEntrada, ate: DataISO): number {
  return fluxoProjetadoEntre(entrada, null, ate);
}
