import { z } from "zod";

export const MEU_PLUGGY_CONNECTOR_ID = 200;

export const conexaoPluggySchema = z.object({
  itemId: z.uuid("informe um Item ID válido"),
  instituicao: z.string().trim().min(1).max(100).optional(),
  connectToken: z.string().min(1).max(8192).optional(),
});

export type ConexaoPluggyDados = z.infer<typeof conexaoPluggySchema>;
export type ConexaoPluggy = {
  itemId: string;
  instituicao: string;
  status: string;
  consentimentoAte: string | null;
};

export type ConexoesPluggy = {
  configurada: boolean;
  conexoes: ConexaoPluggy[];
};

export type TokenPluggy = { accessToken: string };

export type FaturasPluggy = {
  cartoes: {
    id: string;
    nome: string;
    consultadoEm: string | null;
    faturas: { id: string; vencimento: string; fechamento: string | null; totalCentavos: number }[];
  }[];
};

export type ConsultaFaturasPluggy = { consultados: number; faturas: number; falhas: number };
