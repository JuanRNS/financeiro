import type { TipoConta } from "@financeiro/shared";
import type { Account, CreditCard } from "../../generated/prisma/client";

export interface CartaoResposta {
  diaFechamento: number;
  diaVencimento: number;
  limiteCentavos: number | null;
  extratoPluggy?: true;
}

export interface ContaResposta {
  id: string;
  nome: string;
  tipo: TipoConta;
  saldoInicialCentavos: number;
  ativo: boolean;
  cartao?: CartaoResposta;
  saldoCentavos?: number;
}

export type ContaComCartao = Account & { creditCard: CreditCard | null };

/** Cartão traz `cartao`; as demais contas trazem `saldoCentavos`. */
export function paraContaResposta(conta: ContaComCartao, saldoCentavos: number | undefined): ContaResposta {
  const resposta: ContaResposta = {
    id: conta.id,
    nome: conta.nome,
    tipo: conta.tipo,
    saldoInicialCentavos: conta.saldoInicial,
    ativo: conta.ativo,
  };
  if (conta.creditCard) {
    const { diaFechamento, diaVencimento, limite } = conta.creditCard;
    resposta.cartao = {
      diaFechamento, diaVencimento, limiteCentavos: limite,
      ...(limite === null && conta.creditCard.pluggyId && { extratoPluggy: true }),
    };
  }
  if (saldoCentavos !== undefined) resposta.saldoCentavos = saldoCentavos;
  return resposta;
}
