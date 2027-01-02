import { Injectable } from "@nestjs/common";
import { formatarCentavos, mesDe } from "@financeiro/shared";
import type { Mes } from "@financeiro/shared";
import { Relogio } from "../../common/relogio";
import { DashboardService } from "../dashboard/dashboard.service";
import { RecurrencesService } from "../recurrences/recurrences.service";
import { InvoicesService } from "../transactions/invoices.service";
import { TEXTOS } from "./messages";
import { dataLegivel } from "./rascunho";

/** "2026-10" → "10/2026" */
const mesLegivel = (mes: Mes): string => `${mes.slice(5, 7)}/${mes.slice(0, 4)}`;

const STATUS_DA_FATURA = { fechada: "fechada — a pagar", aberta: "aberta — ciclo atual", paga: "paga" } as const;

/** Comandos de consulta: os valores vêm sempre do banco pelos serviços da API. */
@Injectable()
export class CommandsService {
  constructor(
    private readonly painel: DashboardService,
    private readonly recorrencias: RecurrencesService,
    private readonly faturasService: InvoicesService,
    private readonly relogio: Relogio,
  ) {}

  async resumo(): Promise<string> {
    const p = await this.painel.painel(mesDe(this.relogio.hoje()));
    return [
      `Resumo de ${mesLegivel(p.mes)}`,
      `Receitas previstas: ${formatarCentavos(p.receitas.previstasCentavos)}`,
      `Receitas recebidas: ${formatarCentavos(p.receitas.recebidasCentavos)}`,
      `Gastos previstos: ${formatarCentavos(p.gastos.previstosCentavos)}`,
      `Gastos confirmados: ${formatarCentavos(p.gastos.confirmadosCentavos)}`,
      `Parcelas do mês: ${formatarCentavos(p.parcelasDoMesCentavos)}`,
      `Recorrências do mês: ${formatarCentavos(p.recorrenciasDoMesCentavos)}`,
      `Saldo projetado: ${p.saldoProjetadoCentavos === null ? "indisponível" : formatarCentavos(p.saldoProjetadoCentavos)}`,
      `Faturas a pagar: ${p.faturasAbertas.length} (${formatarCentavos(p.faturasAbertas.reduce((soma, f) => soma + (f.restanteCentavos ?? f.totalCentavos), 0))})`,
    ].join("\n");
  }

  async faturas(): Promise<string> {
    const aPagar = await this.faturasService.aPagar();
    if (aPagar.length === 0) return TEXTOS.nenhumaFatura;
    const linhas = aPagar.map(
      (f) =>
        `• ${f.conta} (${mesLegivel(f.mesReferencia)}): ${formatarCentavos(f.restanteCentavos ?? f.totalCentavos)}, vence em ${dataLegivel(f.dataVencimento)} — ${STATUS_DA_FATURA[f.status]}`,
    );
    return ["Faturas a pagar:", ...linhas].join("\n");
  }

  async recorrentes(): Promise<string> {
    const ativas = (await this.recorrencias.listar()).filter((r) => r.status === "ativa");
    if (ativas.length === 0) return TEXTOS.nenhumaRecorrencia;
    const linhas = ativas.map((r) => `• ${r.descricao}: ${formatarCentavos(r.valorCentavos)}, todo dia ${r.diaDoMes}`);
    return ["Recorrências ativas:", ...linhas].join("\n");
  }
}
