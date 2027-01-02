import { BadRequestException, Injectable, Logger } from "@nestjs/common";
import { Cron } from "@nestjs/schedule";
import { mesDe } from "@financeiro/shared";
import { z } from "zod";
import type { Prisma } from "../../generated/prisma/client";
import { usuarioAtualId } from "../../common/current-user";
import { PrismaService } from "../../common/prisma.service";
import { Relogio } from "../../common/relogio";
import { paraDate } from "../transactions/datas";
import { SincronizacaoCreditoService } from "../loans/sincronizacao-credito.service";
import { horarioPluggy, lerConfiguracaoPluggy } from "./configuracoes-pluggy.service";
import { itensConfigurados } from "./itens-configurados";
import { PreviaSincronizacaoService } from "./previa-sincronizacao.service";
import { centavosPluggy as centavos } from "./centavos-pluggy";
import { PluggyErro } from "./pluggy.client";
import { guardarSaldos, guardarSnapshots, saldoInformado } from "./saldos-pluggy.service";
import type { MovimentoClassificado } from "./classificar-movimentos";
import { MOTIVOS_RESOLVIDOS } from "./conciliacao-pluggy.service";
import { MOTIVO_CONCILIACAO_TRIPLA, MOTIVO_EVIDENCIA } from "./pagamento-fatura-conciliacao";
import { pagamentosCompartilhados, situacaoPagamento, valorPagoDaFatura } from "./pagamentos-fatura-pluggy";

const dataISO = z.iso.date();
const dataHora = z.iso.datetime({ offset: true });
const cabeNoBanco = (valor: number) => Number.isInteger(valor) && valor >= -2_147_483_648 && valor <= 2_147_483_647;
/** Resumo seguro de uma falha para o log: nunca a mensagem original, que pode carregar dados ou segredos. */
function resumoDoErro(erro: unknown): string {
  if (erro instanceof PluggyErro && erro.status) return `HTTP ${erro.status}`;
  return erro instanceof Error ? erro.name : "desconhecido";
}

type Coleta = Awaited<ReturnType<PreviaSincronizacaoService["coletar"]>>;
type Registro = Omit<Prisma.PluggyMovimentoCreateManyInput, "motivo"> & {
  ocorridoEm: Date | null;
  tipoConta: string;
  faseBanco: string;
};
type IntegracaoInicial = {
  excluirItemDaColeta: string;
  concluir: (tx: Prisma.TransactionClient, userId: string) => Promise<void>;
};

@Injectable()
export class SincronizacaoMovimentosService {
  private readonly logger = new Logger(SincronizacaoMovimentosService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly relogio: Relogio,
    private readonly previa: PreviaSincronizacaoService,
    private readonly credito: SincronizacaoCreditoService,
  ) {}

  @Cron("* * * * *", { name: "movimentos-pluggy", waitForCompletion: true })
  async verificarAgenda(): Promise<void> {
    const horario = horarioPluggy(new Date());
    try {
      const userId = await usuarioAtualId(this.prisma);
      const configuracao = await lerConfiguracaoPluggy(this.prisma, userId);
      if (configuracao.inicioHistorico && configuracao.horariosMovimentos.includes(horario)) {
        await this.agendar();
      }
    } catch (erro) {
      this.logger.error(`Não foi possível consultar a agenda de movimentos Pluggy (${resumoDoErro(erro)}).`);
    }
  }

  async agendar(): Promise<void> {
    try {
      await this.credito.executar();
    } catch (erro) {
      this.logger.warn(`A sincronização agendada de cartões e contratos da Pluggy falhou (${resumoDoErro(erro)}).`);
    }
    try {
      const resultado = await this.executar();
      this.logger.log(`Movimentos Pluggy: ${resultado.lancados} lançados, ${resultado.pendentes} pendentes, ${resultado.falhas} falhas de coleta.`);
    } catch (erro) {
      this.logger.error(`A sincronização de movimentos Pluggy falhou (${resumoDoErro(erro)}).`);
    }
  }

  async executar(virada?: IntegracaoInicial) {
    const userId = await usuarioAtualId(this.prisma);
    const { inicioHistorico: inicio } = await lerConfiguracaoPluggy(this.prisma, userId);
    if (!inicio) throw new BadRequestException("defina a data inicial nas configurações da Pluggy");
    const itens = await itensConfigurados(this.prisma, userId);
    if (virada) itens.delete(virada.excluirItemDaColeta);
    const coleta = await this.previa.coletar(inicio, itens, true);
    if (coleta.resumo.falhas || coleta.resumo.conexoesSemContas || !coleta.origemPorConta.size) {
      return { lancados: 0, pendentes: 0, falhas: coleta.resumo.falhas + coleta.resumo.conexoesSemContas, coletaIncompleta: true };
    }

    const raw = new Map(coleta.movimentos.map((movimento) => [movimento.transacao.id, movimento]));
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM users WHERE id = ${userId} FOR UPDATE`;
      const pausados = await tx.pluggyConnection.findMany({ where: { userId, ativa: false }, select: { itemId: true } });
      const idsPausados = new Set(pausados.map(({ itemId }) => itemId));
      if ([...coleta.origemPorConta.values()].some(({ itemId }) => idsPausados.has(itemId))) {
        return { lancados: 0, pendentes: 0, falhas: 0, coletaIncompleta: true };
      }
      if (!virada) await guardarSaldos(tx, userId, coleta.contasBancarias);
      const contas = await this.prepararContas(tx, userId, coleta);
      if (!virada) await guardarSnapshots(tx, userId, [...coleta.origemPorConta.values()], inicio);
      const categorias = new Map(await Promise.all((["gasto", "receita"] as const).map(async (tipo) => {
        const categoria = await tx.category.upsert({
          where: { userId_nome_tipo: { userId, nome: "Outros", tipo } }, update: {},
          create: { userId, nome: "Outros", tipo, cor: "#6b7280", icone: "ellipsis" },
        });
        return [tipo, categoria.id] as const;
      })));
      const resolvidos = new Set((await tx.pluggyMovimento.findMany({
        where: { userId, motivo: { in: MOTIVOS_RESOLVIDOS } }, select: { externalId: true },
      })).map(({ externalId }) => externalId));
      const estagios = new Map<string, string>();
      let lancados = 0;

      for (const registro of coleta.classificados) {
        const movimento = raw.get(registro.id);
        if (!movimento || resolvidos.has(registro.id)) continue;
        if (registro.tipo === "transferencia") {
          if (resolvidos.has(registro.idDestino)) {
            estagios.set(registro.id, "lancamento_preexistente");
            continue;
          }
          const ids = [registro.id, registro.idDestino];
          const jaLancado = await tx.transaction.count({ where: { userId, origem: "pluggy", externalId: { in: ids } } });
          if (jaLancado) {
            const anterior = await tx.pluggyMovimento.findUnique({ where: { userId_externalId: { userId, externalId: registro.idDestino } } });
            const motivo = anterior?.motivo === "transferencia_vinculada" ? "transferencia_vinculada" : "lancamento_preexistente";
            ids.forEach((id) => estagios.set(id, motivo));
            continue;
          }
        }
        const registrado = await this.lancar(tx, userId, registro, contas, categorias, coleta);
        estagios.set(registro.id, registrado.motivo);
        lancados += registrado.criados;
        if (registro.tipo === "transferencia") estagios.set(registro.idDestino, registrado.motivo);
      }

      await this.atualizarInvoices(tx, contas, coleta);

      // Movimento que já tem lançamento local de origem Pluggy não pode ficar pendente: a conciliação manual o recusaria.
      const locais = await tx.transaction.findMany({
        where: { userId, origem: "pluggy", externalId: { in: [...estagios.keys()] } }, select: { externalId: true, tipo: true },
      });
      for (const { externalId, tipo } of locais) {
        if (externalId && !MOTIVOS_RESOLVIDOS.includes(estagios.get(externalId) ?? "")) {
          estagios.set(externalId, tipo === "transferencia" ? "transferencia_vinculada" : "lancado");
        }
      }

      // Preenche datas de movimentos resolvidos sem reintroduzir linhas fora da janela.
      const registros = new Map(estagios);
      const hoje = this.relogio.hoje();
      for (const [id, { transacao, conta }] of raw) {
        const data = dataISO.safeParse(transacao.date.slice(0, 10)).data;
        if (conta.type === "BANK" && transacao.status === "POSTED" && resolvidos.has(id) &&
            data && inicio <= data && data <= hoje && !registros.has(id)) {
          registros.set(id, "lancamento_preexistente");
        }
      }
      let pendentes = 0;
      for (const [id, motivo] of registros) {
        const movimento = raw.get(id);
        const origem = movimento && coleta.origemPorConta.get(movimento.conta.id);
        const data = dataISO.safeParse(movimento?.transacao.date.slice(0, 10)).data;
        if (!movimento || !origem) continue;
        const txBanco = movimento.transacao;
        const valor = txBanco.amountInAccountCurrency ?? (txBanco.currencyCode === "BRL" ? txBanco.amount : null);
        const registro: Registro = {
          userId, externalId: id, itemId: origem.itemId, contaId: origem.conta.id,
          contaNome: `${origem.instituicao} · ${origem.conta.name}`, data: data ? paraDate(data) : null,
          centavos: valor !== null && cabeNoBanco(centavos(valor)) ? centavos(valor) : null,
          ocorridoEm: dataHora.safeParse(txBanco.date).success ? new Date(txBanco.date) : null,
          tipoConta: origem.conta.type, faseBanco: txBanco.status,
          descricao: txBanco.description?.trim() || "Movimento bancário",
        };
        const atual = await tx.pluggyMovimento.upsert({
          where: { userId_externalId: { userId, externalId: id } },
          create: { ...registro, motivo },
          update: {},
          select: { motivo: true, ocorridoEm: true, centavos: true, data: true },
        });
        const alterado = atual.centavos !== registro.centavos ||
          (atual.data?.getTime() ?? null) !== (registro.data instanceof Date ? registro.data.getTime() : null) ||
          (!!atual.ocorridoEm && !!registro.ocorridoEm && +atual.ocorridoEm !== +registro.ocorridoEm);
        const motivoFinal = estagios.has(id) && !MOTIVOS_RESOLVIDOS.includes(atual.motivo) ? motivo : atual.motivo;
        await tx.pluggyMovimento.update({
          where: { userId_externalId: { userId, externalId: id } },
          data: {
            motivo: motivoFinal, ocorridoEm: atual.ocorridoEm ?? registro.ocorridoEm, tipoConta: registro.tipoConta,
            faseBanco: alterado || motivoFinal === "sinal_inconsistente" ? "DIVERGENTE" : registro.faseBanco,
          },
        });
        if (estagios.has(id) && !MOTIVOS_RESOLVIDOS.includes(motivoFinal) && motivoFinal !== MOTIVO_EVIDENCIA) pendentes++;
      }
      if (virada) {
        if (!lancados || !pendentes) throw new Error("a primeira importação não atingiu os critérios da virada");
        await virada.concluir(tx, userId);
      }
      return { lancados, pendentes, falhas: 0, coletaIncompleta: false };
    }, { timeout: 60_000 });
  }

  async pendentes(pagina: number) {
    const userId = await usuarioAtualId(this.prisma);
    const itens = await this.prisma.pluggyMovimento.findMany({
      where: { userId, motivo: { notIn: [...MOTIVOS_RESOLVIDOS, MOTIVO_EVIDENCIA] } },
      select: { externalId: true, contaNome: true, data: true, centavos: true, descricao: true, motivo: true },
      orderBy: [{ data: { sort: "desc", nulls: "last" } }, { externalId: "asc" }],
      skip: (pagina - 1) * 30, take: 31,
    });
    return { itens: itens.slice(0, 30), temProxima: itens.length > 30,
      inicio: (await lerConfiguracaoPluggy(this.prisma, userId)).inicioHistorico };

  }

  private async prepararContas(tx: Prisma.TransactionClient, userId: string, coleta: Coleta) {
    const contas = new Map<string, string>();
    for (const [id, { conta, instituicao }] of coleta.origemPorConta) {
      if (conta.type === "CREDIT") {
        const cartao = await tx.creditCard.findUnique({
          where: { pluggyId: id }, select: { accountId: true, account: { select: { userId: true, ativo: true } } },
        });
        if (cartao?.account.userId === userId && cartao.account.ativo) contas.set(id, cartao.accountId);
        continue;
      }
      const existente = await tx.account.findUnique({ where: { pluggyContaId: id }, select: { id: true, userId: true, ativo: true } });
      if (existente) {
        if (existente.userId === userId && existente.ativo) contas.set(id, existente.id);
        continue;
      }
      const saldo = saldoInformado(conta);
      let saldoInicial = saldo?.saldoPluggyCentavos ?? null;
      if (saldoInicial !== null) {
        for (const { conta: origem, transacao } of coleta.movimentos) {
          if (origem.id !== id || transacao.status !== "POSTED" || transacao.date.slice(0, 10) < coleta.resumo.inicio ||
              transacao.date.slice(0, 10) > this.relogio.hoje()) continue;
          const valor = transacao.amountInAccountCurrency ?? (transacao.currencyCode === "BRL" ? transacao.amount : null);
          if (valor === null) {
            saldoInicial = null;
            break;
          }
          saldoInicial -= centavos(valor);
        }
      }
      const nome = `${instituicao} · ${conta.name} · ${id.slice(-8)}`;
      const salva = await tx.account.create({ data: {
        userId, tipo: "corrente", nome, pluggyContaId: id, ...saldo,
        ...(saldoInicial !== null && cabeNoBanco(saldoInicial) && { saldoInicial }),
      } });
      contas.set(id, salva.id);
    }
    return contas;
  }

  private async lancar(
    tx: Prisma.TransactionClient, userId: string, registro: MovimentoClassificado,
    contas: ReadonlyMap<string, string>, categorias: ReadonlyMap<"receita" | "gasto", string>, coleta: Coleta,
  ): Promise<{ criados: number; motivo: string }> {
    if (registro.tipo === "revisao") return { criados: 0, motivo: registro.motivo };
    if (registro.tipo === "evidencia_pagamento_cartao") return { criados: 0, motivo: MOTIVO_EVIDENCIA };
    if (registro.tipo === "pagamento_cartao") return { criados: 0, motivo: "pagamento_cartao_sem_origem_confirmada" };
    const accountId = contas.get(registro.contaId);
    const contaDestinoId = registro.tipo === "transferencia" ? contas.get(registro.contaDestinoId) : undefined;
    if (!accountId || (registro.tipo === "transferencia" && !contaDestinoId)) return { criados: 0, motivo: "conta_sem_vinculo" };

    let competencia = mesDe(registro.data);
    let invoiceId: string | undefined;
    if (registro.tipo === "gasto" && registro.fatura) {
      const invoice = await this.invoiceDaFatura(tx, accountId, registro.contaId, registro.fatura, coleta);
      if ("motivo" in invoice) return { criados: 0, motivo: invoice.motivo };
      competencia = invoice.competencia;
      invoiceId = invoice.invoiceId;
    }
    if (registro.tipo === "transferencia" && registro.fatura && contaDestinoId) {
      // Marca a fatura antes de criar a transferência: se a invoice local não puder ser atualizada, o par vai para revisão.
      const invoice = await this.invoiceDaFatura(tx, contaDestinoId, registro.contaDestinoId, registro.fatura, coleta);
      if ("motivo" in invoice) return { criados: 0, motivo: invoice.motivo };
    }
    const categoryId = registro.tipo === "transferencia" ? undefined : categorias.get(registro.tipo);
    const { count } = await tx.transaction.createMany({
      skipDuplicates: true,
      data: [{ userId, accountId, ...(contaDestinoId && { contaDestinoId }), ...(invoiceId && { invoiceId }),
        ...(categoryId && { categoryId }), externalId: registro.id, tipo: registro.tipo, origem: "pluggy",
        status: "confirmada", descricao: registro.descricao, valorCentavos: registro.centavos,
        dataCompra: paraDate(registro.data), mesCompetencia: competencia }],
    });
    return { criados: count, motivo: registro.tipo === "transferencia" ? "transferencia_vinculada" : "lancado" };
  }

  /**
   * Compras já resolvidas não são reprocessadas, então uma invoice criada antes da quitação ficaria presa:
   * a cada sync reaplica a regra de invoiceDaFatura às faturas cujas invoices locais já têm compras da Pluggy.
   * Uma invoice divergente fica como está e só é contada no log: não há movimento a enviar para revisão.
   * Aberta -> fechada fica com o job diário (daily-job.ts), para haver uma só regra de fechamento.
   */
  private async atualizarInvoices(tx: Prisma.TransactionClient, contas: ReadonlyMap<string, string>, coleta: Coleta) {
    let divergentes = 0;
    for (const [cartaoPluggyId, { conta, faturas }] of coleta.origemPorConta) {
      const accountId = contas.get(cartaoPluggyId);
      if (conta.type !== "CREDIT" || !accountId) continue;
      for (const { id, dueDate } of faturas) {
        const fim = dataISO.safeParse(dueDate?.slice(0, 10)).data;
        if (!id || !fim) continue;
        const invoice = await tx.invoice.findUnique({ where: { accountId_mesReferencia: { accountId, mesReferencia: mesDe(fim) } }, select: { id: true } });
        if (!invoice || !(await tx.transaction.count({ where: { invoiceId: invoice.id, origem: "pluggy" } }))) continue;
        if ("motivo" in (await this.invoiceDaFatura(tx, accountId, cartaoPluggyId, id, coleta))) divergentes++;
      }
    }
    if (divergentes) this.logger.warn(`${divergentes} fatura(s) da Pluggy não atualizada(s): datas divergentes ou lançamentos manuais.`);
  }

  /** Cria ou atualiza a invoice local da fatura da Pluggy: paga (payments[] ou conciliação), fechada ou aberta. */
  private async invoiceDaFatura(
    tx: Prisma.TransactionClient, accountId: string, cartaoPluggyId: string, faturaId: string, coleta: Coleta,
  ): Promise<{ invoiceId: string; competencia: string } | { motivo: string }> {
    const faturas = coleta.origemPorConta.get(cartaoPluggyId)?.faturas ?? [];
    const fatura = faturas.find(({ id }) => id === faturaId);
    const fim = dataISO.safeParse(fatura?.dueDate?.slice(0, 10)).data;
    const fecha = dataISO.safeParse(fatura?.billClosingDate?.slice(0, 10)).data;
    if (!fatura || !fim || !fecha || fecha > fim) return { motivo: "fatura_sem_datas_confirmadas" };
    const competencia = mesDe(fim);
    const hoje = this.relogio.hoje();
    const conciliada = coleta.faturasConciliadas.get(`${cartaoPluggyId}:${faturaId}`);
    const pago = valorPagoDaFatura(fatura, hoje, pagamentosCompartilhados(faturas));
    const quitada = !!conciliada || (fatura.totalAmountCurrencyCode === "BRL" && fatura.totalAmount != null &&
      situacaoPagamento(centavos(fatura.totalAmount), pago) === "paga");
    const trilha = conciliada ? { conciliacaoMotivo: MOTIVO_CONCILIACAO_TRIPLA,
      conciliacaoDebitoId: conciliada.debitoId, conciliacaoCreditoId: conciliada.creditoId } : {};
    let invoice = await tx.invoice.upsert({
      where: { accountId_mesReferencia: { accountId, mesReferencia: competencia } }, update: {},
      create: { accountId, mesReferencia: competencia, dataFechamento: paraDate(fecha), dataVencimento: paraDate(fim),
        status: quitada ? "paga" : fecha > hoje ? "aberta" : "fechada", ...trilha },
    });
    if (+invoice.dataFechamento !== +paraDate(fecha) || +invoice.dataVencimento !== +paraDate(fim)) return { motivo: "fatura_local_divergente" };
    if (quitada && invoice.status !== "paga") {
      // Só promove a invoice se tudo nela veio da Pluggy; lançamentos manuais exigem decisão humana.
      if (await tx.transaction.count({ where: { invoiceId: invoice.id, origem: { not: "pluggy" } } })) return { motivo: "fatura_local_divergente" };
      invoice = await tx.invoice.update({ where: { id: invoice.id }, data: { status: "paga", ...trilha } });
    }
    return { invoiceId: invoice.id, competencia };
  }
}
