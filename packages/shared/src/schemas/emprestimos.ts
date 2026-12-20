import { z } from "zod";
import { dataSchema } from "./comum";

export const tiposContratoCredito = ["emprestimo", "financiamento", "outro"] as const;
const valor = z.number().int().min(0).max(2_147_483_647).nullable().default(null);
const data = dataSchema.nullable().default(null);

export const contratoCreditoSchema = z.object({
  instituicao: z.string().trim().min(1, "informe a instituição").max(100),
  descricao: z.string().trim().min(1, "informe a descrição").max(200),
  tipo: z.enum(tiposContratoCredito),
  valorContratadoCentavos: valor,
  saldoDevedorCentavos: valor,
  proximaParcelaCentavos: valor,
  dataContrato: data,
  dataVencimento: data,
  dataQuitacao: data,
});

export type ContratoCreditoDados = z.infer<typeof contratoCreditoSchema>;
export type ContratoCredito = ContratoCreditoDados & { id: string; origem: "manual" | "pluggy" };

export type SincronizacaoCredito = {
  cartoes: number;
  contratos: number;
  conexoesIgnoradas?: number;
  motivosConexoesIgnoradas?: {
    semContas: number;
    semInstituicao: number;
    repetidas: number;
  };
};
