import type { DataISO, LimitacaoCaixa, Mes } from "@financeiro/shared";
import type { Prisma } from "../../generated/prisma/client";
import type { ContaDisponibilidade } from "@financeiro/shared";

export type DisponibilidadeCaixa = {
  disponibilidade: {
    saldoCentavos: number | null;
    atualizadoEm: string | null;
    contas: ContaDisponibilidade[];
  };
  saldoInicialHistoricoCentavos: number | null;
  saldoFinalHistoricoCentavos: number | null;
  limitacoes: LimitacaoCaixa[];
};

const TIPOS_CORRENTE = new Set(["CHECKING", "CHECKING_ACCOUNT", "CURRENT_ACCOUNT"]);
const msDia = 86_400_000;
const inicioMes = (mes: Mes): DataISO => `${mes}-01`;
const fimMes = (mes: Mes): DataISO => {
  const [ano, numero] = mes.split("-").map(Number);
  return `${ano}-${String(new Date(Date.UTC(ano, numero, 0)).getUTCDate()).padStart(2, "0")}`;
};
const isoData = (data: Date): DataISO => data.toISOString().slice(0, 10);
const deduplicar = (xs: LimitacaoCaixa[]) => [...new Set(xs)];

/** Obtém saldo corrente e só reconstrói meses encerrados quando há cobertura bancária comprovável. */
export async function carregarDisponibilidade(
  tx: Prisma.TransactionClient, userId: string, mes: Mes, hoje: DataISO,
): Promise<DisponibilidadeCaixa> {
  const todasContas = await tx.account.findMany({
    where: { userId, tipo: "corrente", ativo: true, oculta: false, pluggyContaId: { not: null } },
    select: { id: true, nome: true, pluggyContaId: true, saldoPluggyCentavos: true, saldoPluggyAtualizadoEm: true },
    orderBy: { createdAt: "asc" },
  });
  const conexoes = await tx.pluggyConnection.findMany({ where: { userId }, select: { itemId: true, ativa: true } });
  const snapshots = await tx.saldoBancarioSnapshot.findMany({
    where: { accountId: { in: todasContas.map((a) => a.id) } }, orderBy: { atualizadoEm: "desc" },
    select: { accountId: true, atualizadoEm: true, observadoEm: true, itemId: true, subtipo: true, centavos: true, extratoDesde: true },
  });
  const snapshotPorConta = new Map<string, typeof snapshots>();
  for (const snapshot of snapshots) snapshotPorConta.set(snapshot.accountId, [...(snapshotPorConta.get(snapshot.accountId) ?? []), snapshot]);
  const accounts = todasContas.filter((account) => {
    const subtipo = snapshotPorConta.get(account.id)?.[0]?.subtipo?.toUpperCase();
    return !subtipo || TIPOS_CORRENTE.has(subtipo);
  });

  const configuradosPorAmbiente = new Set((process.env.PLUGGY_ITEM_IDS ?? "").split(",").map((id) => id.trim().toLowerCase()).filter(Boolean));
  const limitacoes: LimitacaoCaixa[] = [];
  const contas: ContaDisponibilidade[] = [];
  let atualizadoMaisAntigo: Date | null = null;
  let total = 0;
  let saldoCompleto = accounts.length > 0;
  for (const account of accounts) {
    const item = snapshotPorConta.get(account.id)?.[0]?.itemId;
    const subtipo = snapshotPorConta.get(account.id)?.[0]?.subtipo?.toUpperCase();
    const observadoEm = snapshotPorConta.get(account.id)?.[0]?.observadoEm;
    const data = account.saldoPluggyAtualizadoEm;
    const vinculo = conexoes.find((c) => c.itemId === item);
    const desconectada = !!item && (vinculo ? !vinculo.ativa : !configuradosPorAmbiente.has(item));
    const obsoleta = !data || Date.parse(hoje) - data.getTime() > msDia || !observadoEm || Date.parse(hoje) - observadoEm.getTime() > msDia;
    const situacao: ContaDisponibilidade["situacao"] = desconectada ? "desconectada"
      : !subtipo || !TIPOS_CORRENTE.has(subtipo) || account.saldoPluggyCentavos === null ? "indisponivel"
        : obsoleta ? "desatualizada" : "disponivel";
    contas.push({ id: account.id, nome: account.nome, saldoCentavos: situacao === "disponivel" ? account.saldoPluggyCentavos : null,
      atualizadoEm: data?.toISOString() ?? null, situacao });
    if (situacao !== "disponivel") saldoCompleto = false;
    if (situacao === "desconectada") limitacoes.push("saldo_incompleto");
    else if (situacao === "indisponivel") limitacoes.push("saldo_incompleto");
    else if (situacao === "desatualizada") limitacoes.push("saldo_desatualizado");
    if (situacao === "disponivel") {
      total += account.saldoPluggyCentavos!;
      if (!atualizadoMaisAntigo || data! < atualizadoMaisAntigo) atualizadoMaisAntigo = data!;
    }
  }
  if (!accounts.length) limitacoes.push("sem_contas_elegiveis");
  if (saldoCompleto && accounts.some((a) => a.saldoPluggyAtualizadoEm?.getTime() !== accounts[0]?.saldoPluggyAtualizadoEm?.getTime())) {
    limitacoes.push("sincronizacoes_diferentes");
    saldoCompleto = false;
  }

  let inicial: number | null = null;
  let final: number | null = null;
  if (mes < hoje.slice(0, 7)) {
    const de = inicioMes(mes);
    const ate = fimMes(mes);
    let totalInicial = 0;
    let totalFinal = 0;
    let confiavel = accounts.length > 0;
    for (const account of accounts) {
      const candidatos = snapshotPorConta.get(account.id) ?? [];
      const anchor = candidatos.find((s) => s.extratoDesde && isoData(s.extratoDesde) <= de && isoData(s.atualizadoEm) >= ate);
      if (!anchor) { confiavel = false; continue; }
      const movimentos = await tx.pluggyMovimento.findMany({
        where: { userId, contaId: account.pluggyContaId!, ocorridoEm: { gt: new Date(`${de}T00:00:00.000Z`), lte: anchor.atualizadoEm } },
        select: { externalId: true, centavos: true, ocorridoEm: true, faseBanco: true, motivo: true, tipoConta: true },
      });
      if (movimentos.some((m) => m.tipoConta !== "BANK" || m.faseBanco !== "POSTED" || m.centavos === null || !m.ocorridoEm || m.motivo === "transferencia_vinculada")) {
        confiavel = false;
        limitacoes.push("movimentos_em_revisao");
        continue;
      }
      const deduzirAte = (corte: DataISO) => movimentos.filter((m) => isoData(m.ocorridoEm!) > corte).reduce((s, m) => s + m.centavos!, 0);
      const diaAnterior = new Date(`${de}T00:00:00.000Z`);
      diaAnterior.setUTCDate(diaAnterior.getUTCDate() - 1);
      totalInicial += anchor.centavos - deduzirAte(isoData(diaAnterior));
      totalFinal += anchor.centavos - deduzirAte(ate);
    }
    if (confiavel) { inicial = totalInicial; final = totalFinal; }
    else limitacoes.push("historico_insuficiente");
  }
  return {
    disponibilidade: { saldoCentavos: saldoCompleto ? total : null,
      atualizadoEm: saldoCompleto ? atualizadoMaisAntigo?.toISOString() ?? null : null, contas },
    saldoInicialHistoricoCentavos: inicial, saldoFinalHistoricoCentavos: final,
    limitacoes: deduplicar(limitacoes),
  };
}
