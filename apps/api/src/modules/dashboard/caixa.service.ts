import { hojeSP, mesDe, somarMeses } from "@financeiro/shared";
import type { DataISO, LimitacaoCaixa, Mes } from "@financeiro/shared";
import type { Prisma } from "../../generated/prisma/client";
import { projetarRecorrencias } from "../recurrences/projetar-recorrencias";
import { paraDataISO, paraDate } from "../transactions/datas";
import { carregarDisponibilidade } from "./disponibilidade-caixa";
import { carregarFaturasCaixa } from "../transactions/faturas-caixa";
import { calcularCaixa } from "./motor-caixa";

type Fluxo = { data: DataISO; tipo: "receita" | "gasto"; centavos: number };

export async function calcularCaixaDoUsuario(
  tx: Prisma.TransactionClient, userId: string, mes: Mes, hoje: DataISO,
) {
  const historico = mes < mesDe(hoje);
  const fim = paraDate(`${somarMeses(mes, 1)}-01`);
  const inicio = paraDate(`${mes}-01`);
  const base = await carregarDisponibilidade(tx, userId, mes, hoje);
  const linhas = await tx.transaction.findMany({
    where: {
      userId,
      status: { not: "cancelada" },
      account: { tipo: { not: "cartao" }, oculta: false },
      OR: [
        { dataCompra: { lt: fim, ...(historico && { gte: inicio }) } },
        { realizadoEm: { gte: inicio, lt: fim } },
        { liquidacoes: { some: { data: { gte: inicio, lt: fim } } } },
      ],
    },
    select: {
      accountId: true, dataCompra: true, realizadoEm: true, updatedAt: true, tipo: true, origem: true, status: true,
      valorCentavos: true, account: { select: { tipo: true } }, contaDestino: { select: { tipo: true, oculta: true } },
      liquidacoes: {
        select: { data: true, centavos: true, movimentoId: true, quitaRestante: true, criadoEm: true },
      },
    },
  });

  const movimentos: Fluxo[] = [];
  const pendencias: Fluxo[] = [];
  const limitacoes = new Set<LimitacaoCaixa>(base.limitacoes);
  const referencias = new Map(base.disponibilidade.contas.map((c) => [c.id, c.atualizadoEm]));
  const chave = (conta: string, fluxo: Fluxo) => JSON.stringify([conta, fluxo.tipo, fluxo.data, fluxo.centavos]);
  const importados = new Set(linhas.flatMap((l) => l.origem === "pluggy" && l.status === "confirmada" && l.tipo !== "transferencia"
    ? [chave(l.accountId, { data: paraDataISO(l.dataCompra), tipo: l.tipo, centavos: l.valorCentavos })] : []));
  let baixaPosterior = false;
  function registrarManual(accountId: string, fluxo: Fluxo, registradaEm: Date) {
    if (importados.has(chave(accountId, fluxo))) {
      limitacoes.add("movimentos_em_revisao");
      return;
    }
    const referencia = referencias.get(accountId);
    if (referencia) {
      const corte = new Date(referencia);
      const dia = hojeSP(corte);
      if (fluxo.data > dia || (fluxo.data === dia && registradaEm > corte)) baixaPosterior = true;
    }
    movimentos.push(fluxo);
  }

  for (const linha of linhas) {
    const data = paraDataISO(linha.dataCompra);
    if (linha.tipo === "transferencia") {
      // Pagamento de cartão sai do caixa; transferências entre contas próprias não são receita ou despesa.
      if (linha.origem === "pluggy" && linha.status === "confirmada" &&
          linha.contaDestino?.tipo === "cartao" && !linha.contaDestino.oculta) {
        movimentos.push({ data, tipo: "gasto", centavos: linha.valorCentavos });
      }
      continue;
    }
    const tipo = linha.tipo;
    if (linha.liquidacoes.length > 0) {
      let liquidado = 0;
      for (const pagamento of linha.liquidacoes) {
        liquidado += pagamento.centavos;
        // O lançamento bancário associado já integra o caixa pela sua data original.
        if (!pagamento.movimentoId) {
          registrarManual(linha.accountId, { data: paraDataISO(pagamento.data), tipo, centavos: pagamento.centavos }, pagamento.criadoEm);
        }
      }
      const restante = Math.max(0, linha.valorCentavos - liquidado);
      if (!historico && linha.account.tipo === "corrente" && restante && !linha.liquidacoes.some((p) => p.quitaRestante)) {
        pendencias.push({ data, tipo, centavos: restante });
      }
      continue;
    }
    if (linha.status === "prevista") {
      if (!historico && linha.account.tipo === "corrente") pendencias.push({ data, tipo, centavos: linha.valorCentavos });
      continue;
    }
    if (linha.origem === "pluggy") {
      movimentos.push({ data, tipo, centavos: linha.valorCentavos });
      continue;
    }
    if (linha.realizadoEm) {
      registrarManual(linha.accountId, { data: paraDataISO(linha.realizadoEm), tipo, centavos: linha.valorCentavos }, linha.updatedAt);
      continue;
    }
    // Uma confirmação anterior à trilha de realização pode ter vindo apenas da data prevista.
    limitacoes.add("confirmacoes_sem_evidencia");
  }

  const proximo = somarMeses(mesDe(hoje), 1);
  const faturas = await carregarFaturasCaixa(tx, userId, hoje, mes < proximo ? proximo : mes);
  if (faturas.emRevisao) limitacoes.add("movimentos_em_revisao");
  for (const { accountId, registradoEm, ...fluxo } of faturas.movimentosManuais) registrarManual(accountId, fluxo, registradoEm);
  if (!historico) {
    pendencias.push(...faturas.pendencias);
    pendencias.push(...await projetarRecorrencias(tx, userId, hoje, mes));
  }
  if (baixaPosterior) limitacoes.add("movimentos_em_revisao");
  const disponibilidade = baixaPosterior ? { ...base.disponibilidade, saldoCentavos: null } : base.disponibilidade;
  const caixa = calcularCaixa({ mes, hoje, ...base, disponibilidade, movimentos, pendencias, limitacoes: [...limitacoes] });
  if (caixa.periodo === "atual") caixa.saldoBancarioAtualCentavos = base.disponibilidade.saldoCentavos;
  return { caixa, restantePorFatura: faturas.restantePorFatura };
}
