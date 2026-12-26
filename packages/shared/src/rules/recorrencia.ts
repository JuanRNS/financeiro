import { compararDatas, dataNoMes, mesDe, somarMeses } from "../dates";
import type { DataISO, Ocorrencia } from "../types";

const numeroDoMes = (mes: string): number => Number(mes.slice(0, 4)) * 12 + Number(mes.slice(5, 7));

/** Ocorrências do mês de `hoje` e do seguinte dentro da vigência [inicio, fim]. */
export function ocorrenciasDevidas(
  r: { diaDoMes: number; inicio: DataISO; fim?: DataISO | null; intervaloMeses?: number },
  hoje: DataISO,
): Ocorrencia[] {
  const mesAtual = mesDe(hoje);
  const mesInicial = numeroDoMes(mesDe(r.inicio));
  const intervalo = r.intervaloMeses ?? 1;
  return [mesAtual, somarMeses(mesAtual, 1)]
    .filter((mes) => (numeroDoMes(mes) - mesInicial) % intervalo === 0)
    .map((mes) => ({ data: dataNoMes(mes, r.diaDoMes), mesCompetencia: mes }))
    .filter(
      (o) => compararDatas(o.data, r.inicio) >= 0 && (!r.fim || compararDatas(o.data, r.fim) <= 0),
    );
}

/** Ocorrências de um período, respeitando início, fim e intervalo da recorrência. */
export function ocorrenciasNoPeriodo(
  r: { diaDoMes: number; inicio: DataISO; fim?: DataISO | null; intervaloMeses?: number },
  de: Mes,
  ate: Mes,
): Ocorrencia[] {
  const mesInicial = numeroDoMes(mesDe(r.inicio));
  const intervalo = r.intervaloMeses ?? 1;
  const resultado: Ocorrencia[] = [];
  for (let mes = de; numeroDoMes(mes) <= numeroDoMes(ate); mes = somarMeses(mes, 1)) {
    if ((numeroDoMes(mes) - mesInicial) % intervalo !== 0) continue;
    const data = dataNoMes(mes, r.diaDoMes);
    if (compararDatas(data, r.inicio) < 0 || (r.fim && compararDatas(data, r.fim) > 0)) continue;
    resultado.push({ data, mesCompetencia: mes });
  }
  return resultado;
}
