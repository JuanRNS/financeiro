/** YYYY-MM-DD */
export type DataISO = string;
/** YYYY-MM */
export type Mes = string;

export interface DiasCartao {
  diaFechamento: number;
  diaVencimento: number;
}

export interface ParcelaPlanejada {
  numero: number;
  valorCentavos: number;
  mesReferencia: Mes;
}

export interface Ocorrencia {
  data: DataISO;
  mesCompetencia: Mes;
}
