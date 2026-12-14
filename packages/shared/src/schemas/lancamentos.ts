import { z } from "zod";
import { centavosSchema, dataSchema, descricaoSchema, idSchema } from "./comum";

const camposComuns = {
  accountId: idSchema,
  valorCentavos: centavosSchema,
  descricao: descricaoSchema,
  dataCompra: dataSchema,
};

const gastoOuReceita = (tipo: "gasto" | "receita") =>
  z.object({ tipo: z.literal(tipo), ...camposComuns, categoryId: idSchema });

const transferencia = z
  .object({ tipo: z.literal("transferencia"), ...camposComuns, contaDestinoId: idSchema })
  .refine((t) => t.contaDestinoId !== t.accountId, {
    message: "a conta de destino deve ser diferente da conta de origem",
    path: ["contaDestinoId"],
  });

export const lancamentoCriarSchema = z.discriminatedUnion("tipo", [
  gastoOuReceita("gasto"),
  gastoOuReceita("receita"),
  transferencia,
]);
export type LancamentoCriar = z.infer<typeof lancamentoCriarSchema>;

export const lancamentoAtualizarSchema = z.object({
  categoryId: idSchema.optional(),
  valorCentavos: centavosSchema.optional(),
  descricao: descricaoSchema.optional(),
  dataCompra: dataSchema.optional(),
});
export type LancamentoAtualizar = z.infer<typeof lancamentoAtualizarSchema>;
