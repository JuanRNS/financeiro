import { Body, Controller, Get, Header, Post } from "@nestjs/common";
import { conexaoPluggySchema } from "@financeiro/shared";
import type { ConexaoPluggyDados } from "@financeiro/shared";
import { ZodPipe } from "../../common/zod.pipe";
import { FaturasPluggyService } from "./faturas-pluggy.service";
import { ConexoesService } from "./conexoes.service";

@Controller("pluggy")
export class PluggyController {
  constructor(private readonly conexoes: ConexoesService, private readonly faturas: FaturasPluggyService) {}

  @Get("conexoes")
  @Header("Cache-Control", "no-store")
  listar() {
    return this.conexoes.listar();
  }

  @Get("faturas")
  @Header("Cache-Control", "no-store")
  listarFaturas() {
    return this.faturas.listar();
  }

  @Post("faturas/consultar")
  @Header("Cache-Control", "no-store")
  consultarFaturas() {
    return this.faturas.consultar();
  }

  @Post("connect-token")
  @Header("Cache-Control", "no-store")
  token() {
    return this.conexoes.token();
  }

  @Post("conexoes")
  @Header("Cache-Control", "no-store")
  salvar(@Body(new ZodPipe(conexaoPluggySchema)) dados: ConexaoPluggyDados) {
    return this.conexoes.salvar(dados);
  }
}
