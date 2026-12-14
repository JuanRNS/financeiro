import { z } from "zod";
import { TipoCategoria } from "../enums";

const tipoCategoria = z.enum(TipoCategoria);

export const categoriaCriarSchema = z.object({
  nome: z.string().trim().min(1, "nome obrigatório"),
  tipo: tipoCategoria,
  cor: z.string().min(1).optional(),
  icone: z.string().min(1).optional(),
});
export type CategoriaCriar = z.infer<typeof categoriaCriarSchema>;

export const categoriaAtualizarSchema = categoriaCriarSchema.partial();
export type CategoriaAtualizar = z.infer<typeof categoriaAtualizarSchema>;
