import { dataNoMes, mesDe, somarMeses } from "../dates";
import type { DataISO, Mes, Ocorrencia } from "../types";

const numeroDoMes = (mes: Mes): number => Number(mes.slice(0, 4)) * 12 + Number(mes.slice(5, 7));

type Calendario = { diaDoMes: number; inicio: DataISO; fim?: DataISO | null; intervaloMeses?: number };

/** Ocorrências do mês de hoje e do seguinte, dentro da vigência da série. */
export function ocorrenciasDevidas(recorrencia: Calendario, hoje: DataISO): Ocorrencia[] {
  const atual = mesDe(hoje);
  return ocorrenciasNoPeriodo(recorrencia, atual, somarMeses(atual, 1));
}

/** Lista as datas de uma série no período, respeitando sua frequência e vigência. */
export function ocorrenciasNoPeriodo(recorrencia: Calendario, de: Mes, ate: Mes): Ocorrencia[] {
  const inicio = mesDe(recorrencia.inicio);
  const base = numeroDoMes(inicio);
  const intervalo = recorrencia.intervaloMeses ?? 1;
  const primeiro = Math.max(base, numeroDoMes(de));
  const ultimo = Math.min(numeroDoMes(ate), recorrencia.fim ? numeroDoMes(mesDe(recorrencia.fim)) : Infinity);
  const resultado: Ocorrencia[] = [];
  const primeiraOcorrencia = base + Math.ceil((primeiro - base) / intervalo) * intervalo;
  for (let n = primeiraOcorrencia; n <= ultimo; n += intervalo) {
    const mes = somarMeses(inicio, n - base);
    const data = dataNoMes(mes, recorrencia.diaDoMes);
    if (data >= recorrencia.inicio && (!recorrencia.fim || data <= recorrencia.fim)) {
      resultado.push({ data, mesCompetencia: mes });
    }
  }
  return resultado;
}
