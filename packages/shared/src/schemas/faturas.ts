import { z } from "zod";
import { centavosSchema, dataSchema, idSchema } from "./comum";

export const faturaPagarSchema = z.object({ contaOrigemId: idSchema, data: dataSchema, valorCentavos: centavosSchema.optional() });
export type FaturaPagar = z.infer<typeof faturaPagarSchema>;
