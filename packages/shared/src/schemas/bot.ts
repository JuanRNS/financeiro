import { z } from "zod";
import { Forma, TipoTransacao } from "../enums";
import { dataSchema } from "./comum";

export const interpretacaoBotSchema = z.object({
  tipo: z.enum(TipoTransacao),
  valor_total: z.number().positive().nullable(),
  descricao: z.string(),
  categoria: z.string().nullable(),
  conta: z.string().nullable(),
  forma: z.enum(Forma),
  parcelas: z.number().int().positive().nullable(),
  parcelas_pagas: z.number().int().min(0).optional(),
  recorrente: z.boolean(),
  grupo: z.string().nullable(),
  data: dataSchema.nullable(),
  confianca: z.number().min(0).max(1),
  campos_faltando: z.array(z.string()),
});
export type InterpretacaoBot = z.infer<typeof interpretacaoBotSchema>;
