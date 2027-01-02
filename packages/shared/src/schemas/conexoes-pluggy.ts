import { z } from "zod";
import { dataSchema, idSchema } from "./comum";

export const MEU_PLUGGY_CONNECTOR_ID = 200;

const horariosPluggySchema = z.array(
  z.string().regex(/^([01][0-9]|2[0-3]):[0-5][0-9]$/, "use horários no formato HH:mm"),
).refine((horarios) => new Set(horarios).size === horarios.length, "remova os horários repetidos");

export const configuracaoPluggySchema = z.strictObject({
  inicioHistorico: dataSchema.nullable(),
  horariosMovimentos: horariosPluggySchema,
  horariosFaturas: horariosPluggySchema,
});

export type ConfiguracaoPluggy = z.infer<typeof configuracaoPluggySchema>;

export const conexaoPluggySchema = z.object({
  itemId: z.uuid("informe um Item ID válido"),
  instituicao: z.string().trim().min(1).max(100).optional(),
  connectToken: z.string().min(1).max(8192).optional(),
});

export type ConexaoPluggyDados = z.infer<typeof conexaoPluggySchema>;
export const estadoConexaoPluggySchema = z.strictObject({ ativa: z.boolean() });
export type EstadoConexaoPluggy = z.infer<typeof estadoConexaoPluggySchema>;

export type ConexaoPluggy = {
  itemId: string;
  instituicao: string;
  status: string;
  consentimentoAte: string | null;
  ativa: boolean;
  criadaEm?: string | null;
};

export type ConexoesPluggy = {
  configurada: boolean;
  conexoes: ConexaoPluggy[];
};

export type TokenPluggy = { accessToken: string };

export type SituacaoFaturaPluggy = "paga" | "parcial" | "sem_confirmacao";

export type FontePagamentoFaturaPluggy = "fatura_pluggy" | "conciliacao_pluggy";

export type FaturasPluggy = {
  cartoes: {
    id: string;
    nome: string;
    consultadoEm: string | null;
    faturas: {
      id: string;
      vencimento: string;
      fechamento: string | null;
      totalCentavos: number;
      situacaoPagamento?: SituacaoFaturaPluggy;
      fontePagamento?: FontePagamentoFaturaPluggy;
    }[];
  }[];
};

export type ConsultaFaturasPluggy = { consultados: number; faturas: number; falhas: number };

export const consultaEntradasPluggySchema = z.strictObject({
  itemId: conexaoPluggySchema.shape.itemId,
  contaPluggyId: idSchema.max(200),
  contaId: idSchema,
  inicio: dataSchema,
  fim: dataSchema,
});
export const importarEntradasPluggySchema = consultaEntradasPluggySchema.extend({
  categoriaId: idSchema,
  entradas: z.array(z.strictObject({
    id: idSchema.max(200),
    valorCentavos: z.number().int().positive().max(2_147_483_647),
    data: dataSchema,
  })).min(1).max(500),
});

export type ConsultaEntradasPluggyDados = z.infer<typeof consultaEntradasPluggySchema>;
export type ImportarEntradasPluggyDados = z.infer<typeof importarEntradasPluggySchema>;
export type ContasEntradasPluggy = {
  contas: { itemId: string; id: string; instituicao: string; nome: string; final: string | null }[];
  falhas: number;
};
export type EntradaPluggy = {
  id: string;
  valorCentavos: number;
  data: z.infer<typeof dataSchema>;
  descricao: string;
  possivelDuplicata: boolean;
};
export type ImportacaoEntradasPluggy = { importadas: number; jaImportadas: number };

export const conciliacaoPluggySchema = z.discriminatedUnion("tipo", [
  z.strictObject({ tipo: z.literal("lancamento"), categoriaId: idSchema }),
  z.strictObject({ tipo: z.literal("estorno"), categoriaId: idSchema }),
  z.strictObject({ tipo: z.literal("transferencia"), contraparteId: idSchema.max(200) }),
  z.strictObject({ tipo: z.literal("pagamento_cartao"), contraparteId: idSchema.max(200) }),
]);

export type ConciliacaoPluggyDados = z.infer<typeof conciliacaoPluggySchema>;

export type PendenciaPluggy = {
  externalId: string;
  contaNome: string;
  data: string | null;
  centavos: number | null;
  descricao: string;
  motivo: string;
};

export type OpcoesConciliacaoPluggy = {
  tipoIndividual: "receita" | "gasto" | null;
  contrapartes: (PendenciaPluggy & { tipo: "transferencia" | "pagamento_cartao" })[];
};
