import { hojeSP, mesDe, somarMeses } from "@financeiro/shared";
import type { ContaDisponibilidade, DataISO, LimitacaoCaixa, Mes } from "@financeiro/shared";
import type { Prisma, SaldoBancarioSnapshot } from "../../generated/prisma/client";

export type DisponibilidadeCaixa = {
  disponibilidade: { saldoCentavos: number | null; atualizadoEm: string | null; contas: ContaDisponibilidade[] };
  saldoInicialHistoricoCentavos: number | null;
  saldoFinalHistoricoCentavos: number | null;
  limitacoes: LimitacaoCaixa[];
};

type Movimento = { data: Date | null; ocorridoEm: Date | null; centavos: number | null; faseBanco: string | null };
type ContaComEvidencia = { conta: ContaDisponibilidade; amostras: SaldoBancarioSnapshot[]; movimentos: Movimento[] };

const TIPOS_CORRENTE = new Set(["CHECKING", "CHECKING_ACCOUNT", "CURRENT_ACCOUNT"]);
const instanteDaVirada = (mes: Mes) => new Date(`${mes}-01T00:00:00-03:00`);

function temCobertura(amostra: SaldoBancarioSnapshot, de: Date, ate: Date): boolean {
  if (!amostra.extratoDesde || amostra.observadoEm < ate) return false;
  const inicio = amostra.extratoDesde.toISOString().slice(0, 10);
  // A janela de uma coleta pode ser menor que a solicitada ao provedor.
  const janelaMaxima = `${somarMeses(mesDe(hojeSP(amostra.observadoEm)), -11)}-01`;
  const dia = hojeSP(de);
  return inicio <= dia && janelaMaxima <= dia;
}

function variacao(movimentos: Movimento[], de: Date, ate: Date): number | null {
  let total = 0;
  for (const m of movimentos) {
    if (m.ocorridoEm) {
      if (m.ocorridoEm <= de || m.ocorridoEm > ate) continue;
    } else if (m.data) {
      const dia = m.data.toISOString().slice(0, 10);
      if (dia < hojeSP(de) || dia > hojeSP(ate)) continue;
      if (dia === hojeSP(de) || dia === hojeSP(ate)) return null;
    } else {
      return null;
    }
    if (m.faseBanco !== "POSTED" || m.centavos === null) return null;
    total += m.centavos;
  }
  return total;
}

function saldoNaVirada(evidencia: ContaComEvidencia, corte: Date): number | null {
  const { amostras, movimentos } = evidencia;
  const anterior = amostras.find((a) => a.atualizadoEm <= corte);
  if (!anterior) return null;
  if (+anterior.atualizadoEm === +corte) return anterior.centavos;
  const posterior = amostras.findLast((a) => a.atualizadoEm > corte && temCobertura(a, anterior.atualizadoEm, a.atualizadoEm));
  if (!posterior) return null;
  const total = variacao(movimentos, anterior.atualizadoEm, posterior.atualizadoEm);
  if (total === null || anterior.centavos + total !== posterior.centavos) return null;
  const ateCorte = variacao(movimentos, anterior.atualizadoEm, corte);
  return ateCorte === null ? null : anterior.centavos + ateCorte;
}

function consolidarHistorico(contas: ContaComEvidencia[], corte: Date): number | null {
  if (!contas.length) return null;
  let saldo = 0;
  for (const conta of contas) {
    const amostra = saldoNaVirada(conta, corte);
    if (amostra === null) return null;
    saldo += amostra;
  }
  return saldo;
}

export async function carregarDisponibilidade(
  tx: Prisma.TransactionClient, userId: string, mes: Mes, hoje: DataISO,
): Promise<DisponibilidadeCaixa> {
  const atual = mesDe(hoje);
  const historico = mes < atual;
  const candidatas = await tx.account.findMany({
    where: { userId, tipo: "corrente", ...(historico ? {} : { ativo: true }), oculta: false, pluggyContaId: { not: null } },
    select: {
      id: true, nome: true, pluggyContaId: true, saldoPluggyCentavos: true, saldoPluggyAtualizadoEm: true,
      saldosHistoricos: { orderBy: { atualizadoEm: "desc" } },
    },
    orderBy: { createdAt: "asc" },
  });
  const pausadas = await tx.pluggyConnection.findMany({ where: { userId, ativa: false }, select: { itemId: true } });
  const idsPausados = new Set(pausadas.map((c) => c.itemId));
  const registro = await tx.pluggyMovimento.findMany({
    where: {
      userId, contaId: { in: candidatas.flatMap((c) => c.pluggyContaId ?? []) },
      tipoConta: "BANK", faseBanco: { in: ["POSTED", "DIVERGENTE"] },
    },
    select: { contaId: true, data: true, ocorridoEm: true, centavos: true, faseBanco: true },
  });
  const porConta = new Map<string, Movimento[]>();
  for (const m of registro) {
    const lista = porConta.get(m.contaId) ?? [];
    lista.push(m);
    porConta.set(m.contaId, lista);
  }

  const evidencias: ContaComEvidencia[] = [];
  const limitacoes = new Set<LimitacaoCaixa>();
  const instanteMinimo = new Date(`${hoje}T00:00:00-03:00`).getTime() - 86_400_000;
  for (const a of candidatas) {
    const amostra = a.saldosHistoricos[0];
    if (amostra?.subtipo && !TIPOS_CORRENTE.has(amostra.subtipo.toUpperCase())) continue;
    const data = a.saldoPluggyAtualizadoEm;
    const saldoCentavos = a.saldoPluggyCentavos;
    let situacao: ContaDisponibilidade["situacao"] = "disponivel";
    if (amostra?.itemId && idsPausados.has(amostra.itemId)) situacao = "desconectada";
    else if (!data || saldoCentavos === null) situacao = "indisponivel";
    else if (+data < instanteMinimo) situacao = "desatualizada";
    if (!historico && situacao !== "disponivel") {
      limitacoes.add(situacao === "desatualizada" ? "saldo_desatualizado" : "saldo_incompleto");
    }
    evidencias.push({
      conta: { id: a.id, nome: a.nome, saldoCentavos, atualizadoEm: data?.toISOString() ?? null, situacao },
      amostras: a.saldosHistoricos, movimentos: porConta.get(a.pluggyContaId ?? "") ?? [],
    });
  }

  const saldoInicialHistoricoCentavos = mes <= atual ? consolidarHistorico(evidencias, instanteDaVirada(mes)) : null;
  const saldoFinalHistoricoCentavos = historico ? consolidarHistorico(evidencias, instanteDaVirada(somarMeses(mes, 1))) : null;
  if (historico && (saldoInicialHistoricoCentavos === null || saldoFinalHistoricoCentavos === null)) {
    limitacoes.add("historico_insuficiente");
  }

  const contas = evidencias.map((e) => e.conta);
  if (!historico && !contas.length) limitacoes.add("sem_contas_elegiveis");
  let saldoCentavos: number | null = null;
  let atualizadoEm: string | null = null;
  if (!historico && contas.length && contas.every((c) => c.situacao === "disponivel" && c.atualizadoEm)) {
    const maisRecente = contas.reduce((max, c) => c.atualizadoEm! > max ? c.atualizadoEm! : max, "");
    const corte = new Date(maisRecente);
    const datasDiferentes = contas.some((c) => c.atualizadoEm !== maisRecente);
    if (datasDiferentes) limitacoes.add("sincronizacoes_diferentes");
    let total = 0;
    let coerente = true;
    for (const { conta, amostras, movimentos } of evidencias) {
      const referencia = new Date(conta.atualizadoEm!);
      const amostra = amostras.find((a) => +a.atualizadoEm === +referencia);
      const cobertura = amostra && temCobertura(amostra, referencia, corte);
      const variacaoAteCorte = +referencia === +corte ? 0 : cobertura ? variacao(movimentos, referencia, corte) : null;
      const posterior = movimentos.some((m) => m.ocorridoEm && m.ocorridoEm > corte);
      const conflito = amostra && amostra.centavos !== conta.saldoCentavos;
      if (variacaoAteCorte === null || posterior || conflito) {
        coerente = false;
        if (posterior || conflito) limitacoes.add("movimentos_em_revisao");
      } else {
        total += conta.saldoCentavos! + variacaoAteCorte;
      }
    }
    if (coerente) {
      saldoCentavos = total;
      atualizadoEm = maisRecente;
    } else {
      limitacoes.add("saldo_incompleto");
    }
  }
  return {
    disponibilidade: { saldoCentavos, atualizadoEm, contas },
    saldoInicialHistoricoCentavos, saldoFinalHistoricoCentavos, limitacoes: [...limitacoes],
  };
}
