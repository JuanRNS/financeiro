import { BadRequestException, Controller, Get, Header, NotFoundException, Param, Query, Req, UnauthorizedException } from "@nestjs/common";
import { consultasMcp, mesDe } from "@financeiro/shared";
import { comUsuarioDaIntegracao } from "../../common/current-user";
import { McpLeitura } from "../../common/mcp-leitura";
import type { RequisicaoMcp } from "../../common/mcp-leitura";
import { Relogio } from "../../common/relogio";
import { AccountsService } from "../accounts/accounts.service";
import { DashboardService } from "../dashboard/dashboard.service";
import { InvoicesService } from "../transactions/invoices.service";
import { FaturasPluggyService } from "../pluggy/faturas-pluggy.service";

const LIMITE = 50;
const limitar = <T>(itens: T[]) => ({ quantidadeTotal: itens.length, truncado: itens.length > LIMITE, itens: itens.slice(0, LIMITE) });

@Controller("integracoes/mcp")
export class McpLeituraController {
  constructor(
    private readonly painel: DashboardService,
    private readonly contas: AccountsService,
    private readonly faturas: InvoicesService,
    private readonly faturasPluggy: FaturasPluggyService,
    private readonly relogio: Relogio,
  ) {}

  @Get(":consulta")
  @McpLeitura()
  @Header("Cache-Control", "no-store")
  async consultar(@Req() req: RequisicaoMcp, @Param("consulta") consulta: string, @Query() query: unknown) {
    if (!req.mcpUserId) throw new UnauthorizedException("integração não autorizada");
    if (!Object.hasOwn(consultasMcp, consulta)) throw new NotFoundException("consulta não disponível");
    const nome = consulta as keyof typeof consultasMcp;
    const entrada = consultasMcp[nome].schema.safeParse(query);
    if (!entrada.success) throw new BadRequestException("parâmetros da consulta inválidos");
    const mes = "mes" in entrada.data && entrada.data.mes ? String(entrada.data.mes) : mesDe(this.relogio.hoje());
    return comUsuarioDaIntegracao(req.mcpUserId, async () => {
      const fonte = nome === "consultar_faturas_bancarias" ? "pluggy_armazenada" : "financeiro";
      const dados = await (async () => {
        switch (nome) {
          case "consultar_resumo_mensal": {
            const { receitas, gastos, parcelasDoMesCentavos, recorrenciasDoMesCentavos, saldoProjetadoCentavos } = await this.painel.painel(mes);
            return { mesCompetencia: mes, receitas, gastos, parcelasDoMesCentavos, recorrenciasDoMesCentavos, saldoProjetadoCentavos };
          }
          case "consultar_gastos_por_categoria": {
            const p = await this.painel.painel(mes);
            return { mesCompetencia: mes, incluiPrevistos: true, totalCentavos: p.gastos.previstosCentavos + p.gastos.confirmadosCentavos,
              categorias: limitar(p.gastosPorCategoria.map(({ categoria, totalCentavos }) => ({ categoria, totalCentavos }))) };
          }
          case "consultar_saldos": {
            const contas = (await this.contas.listar()).filter(c => c.ativo);
            return { saldoLocalConfirmado: contas.every(c => c.saldoOrigem !== "pluggy"), contas: limitar(contas.map(c => ({
              nome: c.nome, tipo: c.tipo,
              ...(c.cartao ? { limiteContratadoCentavos: c.cartao.limiteCentavos, diaFechamento: c.cartao.diaFechamento, diaVencimento: c.cartao.diaVencimento }
                : { saldoCentavos: c.saldoCentavos, ...(c.saldoOrigem && {
                  saldoOrigem: c.saldoOrigem, saldoAtualizadoEm: c.saldoAtualizadoEm,
                }) }),
            }))) };
          }
          case "consultar_faturas": {
            if (!("mes" in entrada.data) || !entrada.data.mes) return { modo: "a_pagar", faturas: limitar(await this.faturas.aPagar()) };
            const contas = new Map((await this.contas.listar()).map(c => [c.id, c.nome]));
            const faturas = (await this.faturas.listar()).filter(f => f.mesReferencia === mes);
            return { modo: "competencia", mesReferencia: mes, faturas: limitar(faturas.map(f => ({
              invoiceId: f.id, conta: contas.get(f.accountId), mesReferencia: f.mesReferencia, dataVencimento: f.dataVencimento,
              dataFechamento: f.dataFechamento, status: f.status, totalCentavos: f.totalCentavos,
            }))) };
          }
          case "detalhar_fatura": {
            if (!("id" in entrada.data) || typeof entrada.data.id !== "string") throw new BadRequestException("id obrigatório");
            const f = await this.faturas.detalhar(entrada.data.id);
            const conta = (await this.contas.listar()).find(c => c.id === f.accountId)?.nome;
            return { invoiceId: f.id, conta, mesReferencia: f.mesReferencia, dataVencimento: f.dataVencimento, dataFechamento: f.dataFechamento,
              status: f.status, totalCentavos: f.totalCentavos, gastos: limitar(f.itens.map(i => ({
                descricao: i.descricao, valorCentavos: i.valorCentavos, status: i.status, dataCompra: i.dataCompra,
                parcelaNumero: i.parcelaNumero,
              }))) };
          }
          case "consultar_faturas_bancarias": {
            const { cartoes } = await this.faturasPluggy.listar();
            return { mesVencimento: mes, statusPagamentoDisponivel: false, cartoes: limitar(cartoes.map(c => ({
              nome: c.nome, ultimaConsulta: c.consultadoEm, faturas: limitar(c.faturas.filter(f => f.vencimento.startsWith(mes)).map(f => ({
                vencimento: f.vencimento, fechamento: f.fechamento, totalCentavos: f.totalCentavos,
              }))),
            }))) };
          }
        }
      })();
      return { fonte, moeda: "BRL", consultadoEm: new Date().toISOString(), dados };
    });
  }
}
