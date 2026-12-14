import { z } from "zod";
import { centavosSchema, dataSchema, descricaoSchema, idSchema } from "./comum";

export const parcelamentoCriarSchema = z
  .object({
    accountId: idSchema,
    categoryId: idSchema,
    descricao: descricaoSchema,
    totalCentavos: centavosSchema,
    qtdParcelas: z.number().int().min(1).max(48),
    parcelasPagas: z.number().int().min(0).default(0),
    dataCompra: dataSchema,
  })
  .refine((p) => p.parcelasPagas < p.qtdParcelas, {
    message: "parcelas pagas deve ser menor que a quantidade de parcelas",
    path: ["parcelasPagas"],
  });
export type ParcelamentoCriar = z.infer<typeof parcelamentoCriarSchema>;

export const anteciparSchema = z.object({ parcelaIds: z.array(idSchema).min(1, "informe ao menos uma parcela") });
export type Antecipar = z.infer<typeof anteciparSchema>;
