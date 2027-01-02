import { Body, Controller, Get, Header, Param, Patch, Post, Query } from "@nestjs/common";
import { conciliacaoPluggySchema, configuracaoPluggySchema, conexaoPluggySchema, consultaEntradasPluggySchema, estadoConexaoPluggySchema, importarEntradasPluggySchema } from "@financeiro/shared";
import type { ConciliacaoPluggyDados, ConfiguracaoPluggy, ConexaoPluggyDados, ConsultaEntradasPluggyDados, EstadoConexaoPluggy, ImportarEntradasPluggyDados } from "@financeiro/shared";
import { z } from "zod";
import { ZodPipe } from "../../common/zod.pipe";
import { ConfiguracoesPluggyService } from "./configuracoes-pluggy.service";
import { FaturasPluggyService } from "./faturas-pluggy.service";
import { ConexoesService } from "./conexoes.service";
import { EntradasPluggyService } from "./entradas-pluggy.service";
import { PreviaSincronizacaoService } from "./previa-sincronizacao.service";
import { SincronizacaoMovimentosService } from "./sincronizacao-movimentos.service";
import { SaldosPluggyService } from "./saldos-pluggy.service";
import { ConciliacaoPluggyService } from "./conciliacao-pluggy.service";

@Controller("pluggy")
export class PluggyController {
  constructor(
    private readonly configuracoes: ConfiguracoesPluggyService,
    private readonly conexoes: ConexoesService,
    private readonly faturas: FaturasPluggyService,
    private readonly entradas: EntradasPluggyService,
    private readonly previa: PreviaSincronizacaoService,
    private readonly movimentos: SincronizacaoMovimentosService,
    private readonly saldos: SaldosPluggyService,
    private readonly conciliacao: ConciliacaoPluggyService,
  ) {}

  @Get("configuracoes")
  @Header("Cache-Control", "no-store")
  obterConfiguracoes() {
    return this.configuracoes.obter();
  }

  @Patch("configuracoes")
  @Header("Cache-Control", "no-store")
  atualizarConfiguracoes(@Body(new ZodPipe(configuracaoPluggySchema)) dados: ConfiguracaoPluggy) {
    return this.configuracoes.atualizar(dados);
  }

  @Get("conexoes")
  @Header("Cache-Control", "no-store")
  listar() {
    return this.conexoes.listar();
  }

  @Patch("conexoes/:itemId")
  @Header("Cache-Control", "no-store")
  alterarEstado(
    @Param("itemId", new ZodPipe(conexaoPluggySchema.shape.itemId)) itemId: string,
    @Body(new ZodPipe(estadoConexaoPluggySchema)) dados: EstadoConexaoPluggy,
  ) {
    return this.conexoes.alterarEstado(itemId, dados.ativa);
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

  @Get("entradas/contas")
  @Header("Cache-Control", "no-store")
  contasParaEntradas() {
    return this.entradas.contas();
  }

  @Post("entradas/consultar")
  @Header("Cache-Control", "no-store")
  consultarEntradas(@Body(new ZodPipe(consultaEntradasPluggySchema)) dados: ConsultaEntradasPluggyDados) {
    return this.entradas.consultar(dados);
  }

  @Post("entradas/importar")
  @Header("Cache-Control", "no-store")
  importarEntradas(@Body(new ZodPipe(importarEntradasPluggySchema)) dados: ImportarEntradasPluggyDados) {
    return this.entradas.importar(dados);
  }

  @Get("sincronizacao/previa")
  @Header("Cache-Control", "no-store")
  previaSincronizacao(@Query("inicio", new ZodPipe(z.iso.date())) inicio: string) {
    return this.previa.consultar(inicio);
  }

  @Get("sincronizacao/pendencias")
  @Header("Cache-Control", "no-store")
  pendencias(@Query("pagina", new ZodPipe(z.coerce.number().int().min(1).max(10_000).default(1))) pagina: number) {
    return this.movimentos.pendentes(pagina);
  }

  @Get("sincronizacao/pendencias/:id/opcoes")
  @Header("Cache-Control", "no-store")
  opcoesConciliacao(@Param("id", new ZodPipe(z.string().min(1).max(200))) id: string) {
    return this.conciliacao.opcoes(id);
  }

  @Post("sincronizacao/pendencias/:id/confirmar")
  @Header("Cache-Control", "no-store")
  confirmarPendencia(
    @Param("id", new ZodPipe(z.string().min(1).max(200))) id: string,
    @Body(new ZodPipe(conciliacaoPluggySchema)) dados: ConciliacaoPluggyDados,
  ) {
    return this.conciliacao.confirmar(id, dados);
  }

  @Post("sincronizacao/executar")
  @Header("Cache-Control", "no-store")
  sincronizarMovimentos() {
    return this.movimentos.executar();
  }

  @Post("saldos/atualizar")
  @Header("Cache-Control", "no-store")
  atualizarSaldos() {
    return this.saldos.atualizar();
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
