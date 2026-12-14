import { compararDatas, dataNoMes, mesDe, somarMeses } from "../dates";
import type { TipoConta } from "../enums";
import type { DataISO, DiasCartao, Mes } from "../types";

const MESES_MAXIMOS_A_FRENTE = 2;

export function datasDaFatura(
  mesReferencia: Mes,
  dias: DiasCartao,
): { dataFechamento: DataISO; dataVencimento: DataISO } {
  const mesFechamento = dias.diaFechamento < dias.diaVencimento ? mesReferencia : somarMeses(mesReferencia, -1);
  return {
    dataFechamento: dataNoMes(mesFechamento, dias.diaFechamento),
    dataVencimento: dataNoMes(mesReferencia, dias.diaVencimento),
  };
}

/** Menor fatura cujo fechamento é >= à data da compra (fechamento inclusivo). */
export function mesReferenciaDaCompra(dataCompra: DataISO, dias: DiasCartao): Mes {
  const inicio = mesDe(dataCompra);
  for (let i = 0; i <= MESES_MAXIMOS_A_FRENTE; i++) {
    const mes = somarMeses(inicio, i);
    if (compararDatas(datasDaFatura(mes, dias).dataFechamento, dataCompra) >= 0) return mes;
  }
  throw new Error(`Nenhuma fatura encontrada para a compra de ${dataCompra}`);
}

/** Cartão: mês de vencimento da fatura. Demais contas: mês da compra. */
export function mesCompetencia(tipoConta: TipoConta, data: DataISO, dias?: DiasCartao): Mes {
  if (tipoConta !== "cartao") return mesDe(data);
  if (!dias) throw new Error("Dias de fechamento e vencimento são obrigatórios para cartão");
  return mesReferenciaDaCompra(data, dias);
}
