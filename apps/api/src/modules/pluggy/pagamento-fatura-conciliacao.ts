import { centavosPluggy } from "./centavos-pluggy";
import type { DataISO } from "@financeiro/shared";
import type { Lancamento, MovimentoClassificado } from "./classificar-movimentos";
import type { PluggyConta, PluggyFatura } from "./pluggy.tipos";

const MARCADOR_ANTECIPADO = /PAGTO\s+ANTEC/i;
const JANELA_MS = 5 * 86_400_000;
// Emissor do cartão (nome da instituição) -> CNPJ que identifica o favorecido de um pagamento antecipado por PIX.
const CNPJ_DO_EMISSOR: Readonly<Record<string, string>> = { Bradesco: "60746948000112", "Mercado Pago": "10573521000191" };
export const MOTIVO_EVIDENCIA = "evidencia_pagamento_cartao";
export const MOTIVO_CONCILIACAO_TRIPLA = "debito_bancario_credito_cartao_valor_fatura";

export type FaturaConciliada = { debitoId: string; creditoId: string };
type Origem = { conta: PluggyConta; itemId: string; instituicao: string; faturas: PluggyFatura[] };
type Debito = Lancamento & { tipo: "gasto"; favorecido?: string; naoConfirmado?: true };
type Credito = Pick<Lancamento, "id" | "contaId" | "data" | "centavos" | "instante" | "temHorario">;

/** A soma das compras só é confiável quando o ciclo inteiro (fechamento - 31 dias, erra só para o lado seguro) está dentro da janela lida. */
function cicloDentroDaJanela({ billClosingDate }: PluggyFatura, inicio: DataISO): boolean {
  const fechamento = new Date(`${billClosingDate?.slice(0, 10)}T00:00:00Z`);
  if (Number.isNaN(+fechamento)) return false;
  fechamento.setUTCDate(fechamento.getUTCDate() - 31);
  return fechamento.toISOString().slice(0, 10) >= inicio;
}

const revisao = (id: string, motivo: string): MovimentoClassificado => ({ id, tipo: "revisao", motivo });

/**
 * Pareia o débito bancário de pagamento de fatura com o crédito no cartão (PENDING ou POSTED), ±5 dias.
 * Exige candidato único dos dois lados. Se o valor bate com o total da fatura ou com a soma das compras (esta
 * só com o ciclo dentro da janela lida), a fatura é marcada paga; se não bate (pagamento parcial, excedente ou
 * antecipado), cria só a transferência e nenhuma fatura é marcada.
 * Favorecido conhecido e diferente do CNPJ do emissor (emissor no mapa) é gasto, na mesma instituição ou não.
 * Com vários débitos disputando o mesmo crédito na mesma instituição, o marcador "PAGTO ANTEC" na descrição e o
 * horário a até 60 s do crédito (quando ele tem horário real) desempatam, mas só se sobrar um único débito; o
 * marcador sozinho nunca pareia. Transferência entre contas próprias pareada só por horário prevalece sobre o
 * cartão, exceto quando o lado do cartão também é único (evidência concorrente): os dois lados vão para
 * revisão ambígua. Entre instituições, sem favorecido vai para revisão e só o CNPJ do emissor
 * disputa os créditos. Por cartão e valor, se esses débitos são no máximo os créditos, todos são pareados
 * (por id); senão todos ficam ambíguos. PIX sem favorecido não pareado volta para revisão por natureza não
 * confirmada. Nenhum caso com candidato vira gasto, exceto o terceiro conhecido.
 */
export function conciliarPagamentosDeFatura(registros: MovimentoClassificado[], origem: ReadonlyMap<string, Origem>, inicio: DataISO) {
  const creditos = registros.filter((r): r is MovimentoClassificado & Credito =>
    r.tipo === "pagamento_cartao" || r.tipo === "evidencia_pagamento_cartao");
  const debitos = registros.filter((r): r is Debito => r.tipo === "gasto" && origem.get(r.contaId)?.conta.type === "BANK");
  const entre = (d: { contaId: string }, c: Credito) => origem.get(d.contaId)?.itemId !== origem.get(c.contaId)?.itemId;
  const compete = (d: Debito, c: Credito) => !entre(d, c) ||
    (!!d.favorecido && d.favorecido === CNPJ_DO_EMISSOR[origem.get(c.contaId)?.instituicao ?? ""]);
  const porId = (a: { id: string }, b: { id: string }) => a.id.localeCompare(b.id);
  // Favorecido conhecido e diferente do CNPJ do emissor (emissor no mapa): é gasto, nunca pagamento do cartão.
  const terceiro = (d: Debito, c: Credito) => !!d.favorecido &&
    !!CNPJ_DO_EMISSOR[origem.get(c.contaId)?.instituicao ?? ""] && d.favorecido !== CNPJ_DO_EMISSOR[origem.get(c.contaId)?.instituicao ?? ""];
  const proximos = (d: Debito) => creditos.filter((c) => d.centavos === c.centavos &&
    Math.abs(Date.parse(d.data) - Date.parse(c.data)) <= JANELA_MS && !terceiro(d, c));
  const candidatos = new Map(debitos.map((d) => [d.id, proximos(d).filter((c) => compete(d, c)).sort(porId)]));
  // Desempate por evidência de vínculo (só entre candidatos que já batem valor, ±5 dias e cartão): marcador de
  // pagamento antecipado na descrição e horário a até 60 s do crédito. Só decide se sobrar exatamente um débito.
  const descartados = new Set<string>();
  for (const credito of creditos) {
    const disputam = debitos.filter((d) => candidatos.get(d.id)?.some(({ id }) => id === credito.id));
    if (disputam.length < 2 || disputam.some((d) => entre(d, credito))) continue;
    let restantes = disputam;
    const filtros = [(d: Debito) => MARCADOR_ANTECIPADO.test(d.descricao),
      (d: Debito) => credito.temHorario && d.temHorario && Math.abs(d.instante - credito.instante) <= 60_000];
    for (const filtro of filtros) restantes = restantes.filter(filtro).length ? restantes.filter(filtro) : restantes;
    const [vencedor] = restantes;
    if (restantes.length !== 1 || !vencedor) continue;
    for (const d of disputam.filter(({ id }) => id !== vencedor.id)) {
      candidatos.set(d.id, (candidatos.get(d.id) ?? []).filter(({ id }) => id !== credito.id));
      descartados.add(d.id);
    }
  }
  const debitosPorCredito = new Map<string, number>();
  for (const lista of candidatos.values()) for (const { id } of lista) debitosPorCredito.set(id, (debitosPorCredito.get(id) ?? 0) + 1);

  const substitutos = new Map<string, MovimentoClassificado>();
  const extras: MovimentoClassificado[] = [];
  // Transferência entre contas pareada só por horário (sem documentos): vale mais que o cartão, a menos que o lado do
  // cartão também seja único (1 crédito candidato e nenhum outro débito disputando-o): evidência concorrente => revisão.
  const proprias = registros.filter((r): r is Extract<MovimentoClassificado, { tipo: "transferencia" }> => r.tipo === "transferencia" && !!r.pareadoPorHorario);
  const creditosDaPropria = new Map(proprias.map((t) => [t.id, creditos.filter((c) => !entre(t, c) && t.centavos === c.centavos &&
    Math.abs(Date.parse(t.data) - Date.parse(c.data)) <= JANELA_MS)]));
  const propriasPorCredito = new Map<string, number>();
  for (const lista of creditosDaPropria.values()) for (const { id } of lista) propriasPorCredito.set(id, (propriasPorCredito.get(id) ?? 0) + 1);
  for (const t of proprias) {
    const lista = creditosDaPropria.get(t.id) ?? [];
    const [credito] = lista;
    if (lista.length !== 1 || !credito || (debitosPorCredito.get(credito.id) ?? 0) + (propriasPorCredito.get(credito.id) ?? 0) !== 1) continue;
    substitutos.set(t.id, revisao(t.id, "pagamento_cartao_ambiguo"));
    extras.push(revisao(t.idDestino, "pagamento_cartao_ambiguo")); // a contrapartida deixa de estar vinculada
  }
  const pareados = new Set<string>();
  const conciliadas = new Map<string, FaturaConciliada>();
  const faturasQueBatem = (d: Debito, credito: Credito) => {
    const comprasPorFatura = new Map<string, number>();
    for (const r of registros) {
      if (r.tipo === "gasto" && r.contaId === credito.contaId && r.fatura) comprasPorFatura.set(r.fatura, (comprasPorFatura.get(r.fatura) ?? 0) + r.centavos);
    }
    return (origem.get(credito.contaId)?.faturas ?? []).filter((fatura) => !!fatura.id &&
      ((fatura.totalAmountCurrencyCode === "BRL" && fatura.totalAmount != null && centavosPluggy(fatura.totalAmount) === d.centavos) ||
        (cicloDentroDaJanela(fatura, inicio) && comprasPorFatura.get(fatura.id ?? "") === d.centavos)));
  };
  const parear = (debito: Debito, credito: Credito, fatura?: string) => {
    pareados.add(credito.id);
    if (fatura) conciliadas.set(`${credito.contaId}:${fatura}`, { debitoId: debito.id, creditoId: credito.id });
    substitutos.set(debito.id, { ...debito, tipo: "transferencia", contaDestinoId: credito.contaId, idDestino: credito.id, ...(fatura && { fatura }) });
  };

  const grupos = new Map<string, Debito[]>(); // débitos do emissor, por cartão e valor
  const contestados = new Set<string>(); // créditos que também são candidatos de um débito da mesma instituição
  for (const debito of debitos) {
    const lista = candidatos.get(debito.id) ?? [];
    const [credito, ...outros] = lista;
    if (!credito) {
      if (descartados.has(debito.id)) continue; // perdeu o desempate: segue o fluxo normal
      if (proximos(debito).length) substitutos.set(debito.id, revisao(debito.id, "pagamento_cartao_entre_instituicoes"));
      continue;
    }
    if (lista.every((c) => entre(debito, c))) {
      if (lista.some((c) => c.contaId !== credito.contaId)) { // créditos em cartões diferentes: não há como escolher
        substitutos.set(debito.id, revisao(debito.id, "pagamento_cartao_ambiguo"));
        continue;
      }
      const chave = `${credito.contaId}:${debito.centavos}`;
      grupos.set(chave, [...(grupos.get(chave) ?? []), debito]);
      continue;
    }
    lista.forEach(({ id }) => contestados.add(id));
    if (outros.length || debitosPorCredito.get(credito.id) !== 1) {
      substitutos.set(debito.id, revisao(debito.id, "pagamento_cartao_ambiguo"));
      continue;
    }
    const faturas = faturasQueBatem(debito, credito);
    if (faturas.length > 1) {
      substitutos.set(debito.id, revisao(debito.id, "pagamento_cartao_ambiguo"));
      continue;
    }
    parear(debito, credito, faturas[0]?.id ?? undefined); // sem fatura que bata: pagamento parcial/antecipado, só a transferência
  }

  for (const lista of grupos.values()) {
    const ds = lista.sort(porId);
    const cs = new Map(ds.flatMap((d) => candidatos.get(d.id) ?? []).map((c) => [c.id, c]));
    const usados = new Set<string>();
    const pares = ds.map((d) => {
      const c = (candidatos.get(d.id) ?? []).find(({ id }) => !usados.has(id));
      if (c) usados.add(c.id);
      return [d, c] as const;
    });
    if (ds.length > cs.size || [...cs.keys()].some((id) => contestados.has(id)) || pares.some(([, c]) => !c)) {
      for (const d of ds) substitutos.set(d.id, revisao(d.id, "pagamento_cartao_ambiguo"));
      continue;
    }
    for (const [d, c] of pares) {
      const faturas = c ? faturasQueBatem(d, c) : [];
      if (!c || faturas.length > 1) substitutos.set(d.id, revisao(d.id, "pagamento_cartao_ambiguo"));
      else parear(d, c, faturas[0]?.id ?? undefined);
    }
  }
  for (const d of debitos) { // PIX sem favorecido que não foi pareado volta para revisão
    if (d.naoConfirmado && !substitutos.has(d.id)) substitutos.set(d.id, revisao(d.id, "natureza_nao_confirmada"));
  }
  return {
    classificados: [...registros.filter(({ id }) => !pareados.has(id)).map((r) => substitutos.get(r.id) ?? r), ...extras],
    conciliadas,
  };
}
