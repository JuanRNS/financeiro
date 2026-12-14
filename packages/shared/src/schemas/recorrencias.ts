import { z } from "zod";
import { centavosSchema, dataSchema, descricaoSchema, diaSchema, idSchema } from "./comum";

const intervaloMeses = z.union([z.literal(1), z.literal(2)]).optional();

export const recorrenciaCriarSchema = z
  .object({
    accountId: idSchema,
    categoryId: idSchema,
    descricao: descricaoSchema,
    valorCentavos: centavosSchema,
    diaDoMes: diaSchema,
    intervaloMeses,
    inicio: dataSchema,
    fim: dataSchema.optional(),
  })
  .refine((r) => r.fim === undefined || r.fim >= r.inicio, {
    message: "o fim não pode ser anterior ao início",
    path: ["fim"],
  });
export type RecorrenciaCriar = z.infer<typeof recorrenciaCriarSchema>;

export const recorrenciaAtualizarSchema = z.object({
  categoryId: idSchema.optional(),
  descricao: descricaoSchema.optional(),
  valorCentavos: centavosSchema.optional(),
  diaDoMes: diaSchema.optional(),
  intervaloMeses,
  fim: dataSchema.nullable().optional(),
});
export type RecorrenciaAtualizar = z.infer<typeof recorrenciaAtualizarSchema>;
