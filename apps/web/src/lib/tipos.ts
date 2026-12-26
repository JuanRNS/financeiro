import type {
  DataISO,
  Mes,
  Origem,
  StatusFatura,
  StatusParcelamento,
  StatusRecorrencia,
  StatusTransacao,
  TipoCategoria,
  TipoConta,
  TipoTransacao,
} from "@financeiro/shared";

// Respostas JSON da API (apps/api/src/modules/*/respostas). Só os campos que a web usa.

export interface Conta {
  id: string;
  nome: string;
  tipo: TipoConta;
  saldoInicialCentavos: number;
  ativo: boolean;
  cartao?: { diaFechamento: number; diaVencimento: number; limiteCentavos: number | null; extratoPluggy?: true };
  saldoCentavos?: number;
  saldoOrigem?: "pluggy";
  saldoAtualizadoEm?: string;
}

export interface Categoria {
  id: string;
  nome: string;
  tipo: TipoCategoria;
  cor: string;
  icone: string;
}

export interface Lancamento {
  id: string;
  accountId: string;
  contaDestinoId: string | null;
  categoryId: string | null;
  invoiceId: string | null;
  installmentPurchaseId: string | null;
  recurrenceId: string | null;
  parcelaNumero: number | null;
  tipo: TipoTransacao;
  valorCentavos: number;
  descricao: string;
  dataCompra: DataISO;
  realizadoEm?: string | null;
  mesCompetencia: Mes;
  status: StatusTransacao;
  origem: Origem;
}

export interface Fatura {
  id: string;
  accountId: string;
  mesReferencia: Mes;
  dataFechamento: DataISO;
  dataVencimento: DataISO;
  status: StatusFatura;
  totalCentavos: number;
}

export interface FaturaDetalhe extends Fatura {
  itens: Lancamento[];
  pagamentos: Lancamento[];
  restanteCentavos?: number;
}

export interface Parcela {
  id: string;
  numero: number;
  valorCentavos: number;
  mesCompetencia: Mes;
  status: StatusTransacao;
  invoiceId: string;
}

export interface Parcelamento {
  id: string;
  accountId: string;
  categoryId: string;
  descricao: string;
  valorTotalCentavos: number;
  qtdParcelas: number;
  parcelasPagas: number;
  dataCompra: DataISO;
  status: StatusParcelamento;
  parcelas: Parcela[];
}

export interface Recorrencia {
  id: string;
  accountId: string;
  categoryId: string;
  descricao: string;
  valorCentavos: number;
  diaDoMes: number;
  intervaloMeses?: number;
  inicio: DataISO;
  fim: DataISO | null;
  status: StatusRecorrencia;
  tipo: TipoCategoria;
}
