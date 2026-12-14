import { z } from "zod";
import { dataSchema, idSchema } from "./comum";

export const faturaPagarSchema = z.object({ contaOrigemId: idSchema, data: dataSchema });
export type FaturaPagar = z.infer<typeof faturaPagarSchema>;
