import { z } from "zod";

const mes = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, "use AAAA-MM").optional();
const mesInput = z.strictObject({ mes });
const vazio = z.strictObject({});
const faturaInput = z.strictObject({ id: z.string().min(1).max(128) });

/** Contrato fechado compartilhado pelo MCP e pela API; nenhum caminho, SQL ou filtro livre. */
export const consultasMcp = {
  consultar_resumo_mensal: {
    schema: mesInput,
    descricao: "Resumo por competência (AAAA-MM, padrão mês atual): receitas recebidas/previstas, gastos confirmados/previstos, parcelas, recorrências e saldo projetado. Não confundir saldo projetado com saldo disponível em conta. Transferências e cancelados ficam fora.",
  },
  consultar_saldos: {
    schema: vazio,
    descricao: "Saldos locais das contas ativas, calculados exclusivamente pelos lançamentos confirmados. Cartões mostram limite contratado (nulo se flexível), não saldo disponível. Não consulta saldo bancário em tempo real.",
  },
  consultar_faturas: {
    schema: mesInput,
    descricao: "Faturas internas, calculadas pelos lançamentos do sistema. Sem mês, retorna faturas a pagar (ciclo atual e anteriores); com AAAA-MM, lista faturas da competência, inclusive pagas. Não somar com as faturas da Pluggy.",
  },
  detalhar_fatura: {
    schema: faturaInput,
    descricao: "Detalha uma fatura interna pelo id retornado por consultar_faturas. Inclui gastos não cancelados, limitado aos primeiros 50 itens; total refere-se à fatura completa.",
  },
  consultar_faturas_bancarias: {
    schema: mesInput,
    descricao: "Faturas oficiais já armazenadas pela Pluggy, do mês de vencimento solicitado (AAAA-MM, padrão atual). Mostra última consulta disponível; não sincroniza bancos, não informa se a fatura foi paga, e não deve ser somada à fatura interna.",
  },
  consultar_gastos_por_categoria: {
    schema: mesInput,
    descricao: "Totais de gastos por categoria no mês de competência (AAAA-MM, padrão atual), previstos e confirmados juntos, excluindo transferências e cancelados.",
  },
} as const;

export type ConsultaMcp = keyof typeof consultasMcp;
