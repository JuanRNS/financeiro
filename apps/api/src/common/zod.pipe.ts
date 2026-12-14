import { BadRequestException } from "@nestjs/common";
import type { PipeTransform } from "@nestjs/common";
import { z } from "zod";

// Mensagens padrão do Zod em português; as mensagens próprias dos schemas já são.
z.config(z.locales.pt());

export class ZodPipe<T extends z.ZodType> implements PipeTransform<unknown, z.output<T>> {
  constructor(private readonly schema: T) {}

  transform(valor: unknown): z.output<T> {
    const resultado = this.schema.safeParse(valor);
    if (resultado.success) return resultado.data;
    const [primeiro] = resultado.error.issues;
    const caminho = primeiro?.path.join(".");
    const mensagem = primeiro?.message ?? "dados inválidos";
    throw new BadRequestException(caminho ? `${caminho}: ${mensagem}` : mensagem);
  }
}
