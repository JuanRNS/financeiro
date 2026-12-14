import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, Patch, Post } from "@nestjs/common";
import { categoriaAtualizarSchema, categoriaCriarSchema } from "@financeiro/shared";
import type { CategoriaAtualizar, CategoriaCriar } from "@financeiro/shared";
import { ZodPipe } from "../../common/zod.pipe";
import { CategoriesService } from "./categories.service";
import type { CategoriaResposta } from "./categories.service";

@Controller("categories")
export class CategoriesController {
  constructor(private readonly categorias: CategoriesService) {}

  @Get()
  listar(): Promise<CategoriaResposta[]> {
    return this.categorias.listar();
  }

  @Post()
  criar(@Body(new ZodPipe(categoriaCriarSchema)) dados: CategoriaCriar): Promise<CategoriaResposta> {
    return this.categorias.criar(dados);
  }

  @Patch(":id")
  atualizar(
    @Param("id") id: string,
    @Body(new ZodPipe(categoriaAtualizarSchema)) dados: CategoriaAtualizar,
  ): Promise<CategoriaResposta> {
    return this.categorias.atualizar(id, dados);
  }

  @Delete(":id")
  @HttpCode(HttpStatus.NO_CONTENT)
  remover(@Param("id") id: string): Promise<void> {
    return this.categorias.remover(id);
  }
}
