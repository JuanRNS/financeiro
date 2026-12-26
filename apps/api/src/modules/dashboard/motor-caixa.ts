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
  const movimentosDoMes = movimentos.filter((f) => f.data >= primeiro && f.data <= ultimo);
  // Pendências vencidas continuam compondo o caixa atual até serem liquidadas.
  const pendenciasDoMes = historico ? [] : pendencias.filter((f) => f.data <= ultimo);
  const realizados = totais(movimentosDoMes);
  const previstas = totais(pendenciasDoMes);
  const vencidas = pendenciasDoMes
    .filter((f) => f.tipo === "gasto" && f.data < hoje)
    .reduce((s, f) => somar(s, f.centavos), 0);

  const saldoInicialCentavos = historico ? entrada.saldoInicialHistoricoCentavos : disponibilidade.saldoCentavos;
  const movimentosFuturos = periodo === "futuro"
    ? totais(movimentos.filter((f) => f.data > hoje && f.data <= ultimo)).resultado
    : 0;
  const saldoFinalCentavos = historico
    ? entrada.saldoFinalHistoricoCentavos
    : disponibilidade.saldoCentavos === null ? null : somar(
      disponibilidade.saldoCentavos,
      somar(movimentosFuturos, somar(previstas.receitas, -previstas.gastos)),
    );
  const saldoTransportadoCentavos = historico ? null : saldoFinalCentavos;

  return {
    periodo,
    saldoInicialCentavos,
    saldoBancarioAtualCentavos: historico ? null : disponibilidade.saldoCentavos,
    saldoBancarioAtualizadoEm: historico ? null : disponibilidade.atualizadoEm,
    receitasRecebidasCentavos: realizados.receitas,
    receitasPendentesCentavos: previstas.receitas,
    despesasPagasCentavos: realizados.gastos,
    despesasPendentesCentavos: previstas.gastos,
    despesasVencidasCentavos: vencidas,
    resultadoRealizadoCentavos: realizados.resultado,
    saldoFinalCentavos,
    saldoTransportadoCentavos,
    insuficienciaCentavos: saldoFinalCentavos !== null && saldoFinalCentavos < 0 ? -saldoFinalCentavos : null,
    contas: historico ? [] : disponibilidade.contas,
    limitacoes: [...entrada.limitacoes],
  };
}
