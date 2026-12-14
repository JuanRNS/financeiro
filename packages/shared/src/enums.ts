export const TipoConta = { corrente: "corrente", cartao: "cartao", dinheiro: "dinheiro", vr_va: "vr_va" } as const;
export type TipoConta = (typeof TipoConta)[keyof typeof TipoConta];

export const TipoCategoria = { gasto: "gasto", receita: "receita" } as const;
export type TipoCategoria = (typeof TipoCategoria)[keyof typeof TipoCategoria];

export const TipoTransacao = { gasto: "gasto", receita: "receita", transferencia: "transferencia" } as const;
export type TipoTransacao = (typeof TipoTransacao)[keyof typeof TipoTransacao];

export const StatusTransacao = { prevista: "prevista", confirmada: "confirmada", cancelada: "cancelada" } as const;
export type StatusTransacao = (typeof StatusTransacao)[keyof typeof StatusTransacao];

export const Origem = { bot: "bot", web: "web", pluggy: "pluggy" } as const;
export type Origem = (typeof Origem)[keyof typeof Origem];

export const StatusFatura = { aberta: "aberta", fechada: "fechada", paga: "paga" } as const;
export type StatusFatura = (typeof StatusFatura)[keyof typeof StatusFatura];

export const StatusParcelamento = { ativa: "ativa", quitada: "quitada", cancelada: "cancelada" } as const;
export type StatusParcelamento = (typeof StatusParcelamento)[keyof typeof StatusParcelamento];

export const StatusRecorrencia = { ativa: "ativa", cancelada: "cancelada" } as const;
export type StatusRecorrencia = (typeof StatusRecorrencia)[keyof typeof StatusRecorrencia];

export const StatusBotMessage = { aguardando: "aguardando", confirmada: "confirmada", descartada: "descartada" } as const;
export type StatusBotMessage = (typeof StatusBotMessage)[keyof typeof StatusBotMessage];

export const Forma = { a_vista: "a_vista", parcelado: "parcelado", recorrente: "recorrente" } as const;
export type Forma = (typeof Forma)[keyof typeof Forma];
