import { z } from "zod";
import { TipoConta } from "../enums";
import { diaSchema } from "./comum";

const tipoConta = z.enum(TipoConta);

const saldoInicialSchema = z.number().int("centavos devem ser inteiros");

const cartaoSchema = z.object({
  diaFechamento: diaSchema,
  diaVencimento: diaSchema,
  limiteCentavos: z.number().int().min(0, "limite não pode ser negativo").max(2_147_483_647).nullable(),
});

export const contaCriarSchema = z
  .object({
    nome: z.string().trim().min(1, "nome obrigatório"),
    tipo: tipoConta,
    saldoInicialCentavos: saldoInicialSchema.default(0),
    cartao: cartaoSchema.optional(),
  })
  .refine((c) => (c.tipo === "cartao") === (c.cartao !== undefined), {
    message: "cartão exige os dados do cartão e as demais contas não os aceitam",
    path: ["cartao"],
  });
export type ContaCriar = z.infer<typeof contaCriarSchema>;

export const contaAtualizarSchema = z.object({
  nome: z.string().trim().min(1, "nome obrigatório").optional(),
  ativo: z.boolean().optional(),
  saldoInicialCentavos: saldoInicialSchema.optional(),
  cartao: cartaoSchema.partial().optional(),
});
export type ContaAtualizar = z.infer<typeof contaAtualizarSchema>;

export type ExtratoCartao = {
  nome: string;
  desde: string;
  faturas: { id: string; vencimento: string; fechamento: string | null; totalCentavos: number; moeda: string }[];
  gastos: { id: string; data: string; descricao: string | null; valorCentavos: number; moeda: string; pendente: boolean }[];
};
