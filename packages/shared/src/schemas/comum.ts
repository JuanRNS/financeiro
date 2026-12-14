import { z } from "zod";

export const idSchema = z.string().min(1, "id obrigatório");
export const centavosSchema = z.number().int("centavos devem ser inteiros").positive("valor deve ser positivo");
export const dataSchema = z.iso.date("data inválida, use AAAA-MM-DD");
export const descricaoSchema = z.string().trim().min(1, "descrição obrigatória");
export const diaSchema = z.number().int().min(1).max(31);
