import { centavosPluggy } from "./centavos-pluggy";
import type { DataISO } from "@financeiro/shared";
import { z } from "zod";
import type { PluggyConta, PluggyTransacao } from "./pluggy.tipos";
import { ehSaqueCartaoPix } from "./saque-cartao-pix";

const dataISO = z.iso.date();
const DIA_MS = 86_400_000;

export type Movimento = {
  conta: Pick<PluggyConta, "id" | "type" | "currencyCode">;
  transacao: PluggyTransacao;
};

export type Lancamento = {
  id: string;
  contaId: string;
  data: DataISO;
  centavos: number;
  descricao: string;
  /** Instante do campo date da Pluggy; só tem horário real quando não é meia-noite UTC nem 03:00Z (data pura em BRT). */
  instante: number;
  temHorario: boolean;
};

export type MovimentoClassificado =
  | (Lancamento & { tipo: "receita" | "gasto"; fatura?: string; favorecido?: string; naoConfirmado?: true })
  | (Lancamento & { tipo: "transferencia"; contaDestinoId: string; idDestino: string; fatura?: string; pareadoPorHorario?: true })
  | (Lancamento & { tipo: "evidencia_pagamento_cartao"; fatura?: string })
  | { id: string; tipo: "revisao"; motivo: string }
  | { id: string; tipo: "pagamento_cartao"; fatura: string } & Pick<Lancamento, "contaId" | "data" | "centavos" | "instante" | "temHorario">;

type Candidato = {
  conta: Movimento["conta"];
  transacao: PluggyTransacao;
  lancamento: Lancamento;
  documentoOrigem: string | null;
  documentoDestino: string | null;
};

function documento(parte: NonNullable<PluggyTransacao["paymentData"]>["payer"]): string | null {
  const valor = parte?.documentNumber;
  const digitos = (typeof valor === "string" ? valor : valor?.value)?.replace(/\D/g, "");
  return digitos?.length === 11 || digitos?.length === 14 ? digitos : null;
}

function instanteDe(date: string): Pick<Lancamento, "instante" | "temHorario"> {
  const instante = Date.parse(date);
  const noDia = instante % DIA_MS;
  return { instante, temHorario: !Number.isNaN(instante) && noDia !== 0 && noDia !== 3 * 3_600_000 };
}

export function datasProximas(a: DataISO, b: DataISO): boolean {
  return Math.abs(Date.parse(a) - Date.parse(b)) <= 3 * DIA_MS;
}

function pertenceAoTitular(dados: Candidato): boolean {
  return dados.documentoOrigem !== null && dados.documentoOrigem === dados.documentoDestino;
}

function mesmoTitular(debito: Candidato, credito: Candidato): boolean {
  return pertenceAoTitular(debito) && pertenceAoTitular(credito) && debito.documentoOrigem === credito.documentoOrigem;
}

/**
 * PIX do débito sem favorecido identificado: só o horário real (<= 60 s) dos dois lados sustenta a contrapartida.
 * O crédito pode vir sem pagador ou com o mesmo pagador do débito (mesmo titular); pagador diferente não conta.
 */
function semDocumentos(debito: Candidato, credito: Candidato): boolean {
  const { temHorario: aHora, instante: a } = debito.lancamento;
  const { temHorario: bHora, instante: b } = credito.lancamento;
  return debito.transacao.operationType === "PIX" && credito.transacao.operationType === "PIX"
    && !debito.documentoDestino && (!credito.documentoOrigem || credito.documentoOrigem === debito.documentoOrigem) && aHora && bHora && Math.abs(a - b) <= 60_000;
}

function corresponde(debito: Candidato, credito: Candidato): boolean {
  const de = debito.transacao.paymentData?.referenceNumber;
  const para = credito.transacao.paymentData?.referenceNumber;
  return debito.conta.id !== credito.conta.id
    && debito.lancamento.centavos === credito.lancamento.centavos
    && datasProximas(debito.lancamento.data, credito.lancamento.data)
    && (de && para ? de === para : mesmoTitular(debito, credito) || semDocumentos(debito, credito));
}

/** Par aceito só pelo horário (sem referência nem documentos); a conciliação de cartão o trata como evidência mais fraca. */
function viaHorario(debito: Candidato, credito: Candidato): boolean {
  const de = debito.transacao.paymentData?.referenceNumber;
  const para = credito.transacao.paymentData?.referenceNumber;
  return !(de && para) && !mesmoTitular(debito, credito);
}

export function classificarMovimentos(movimentos: Movimento[], inicio: DataISO, hoje: DataISO): MovimentoClassificado[] {
  const candidatos = new Map<string, Candidato>();
  const resultado: MovimentoClassificado[] = [];
  for (const { conta, transacao } of movimentos) {
    const { id, status } = transacao;
    // Crédito PENDING no cartão não é lançado: serve de evidência para o débito bancário correspondente.
    const evidencia = status === "PENDING" && conta.type === "CREDIT" && transacao.type === "CREDIT";
    if ((status !== "POSTED" && !evidencia) || candidatos.has(id)) continue;
    const data = dataISO.safeParse(transacao.date.slice(0, 10)).data;
    if (data && (data < inicio || data > hoje)) continue;
    const valor = transacao.amountInAccountCurrency ?? (transacao.currencyCode === "BRL" ? transacao.amount : null);
    const centavos = valor === null ? null : Math.abs(centavosPluggy(valor));
    if (!id || !data || conta.currencyCode !== "BRL" || !centavos || centavos > 2_147_483_647 ||
        !["BANK", "CREDIT"].includes(conta.type) || !["CREDIT", "DEBIT"].includes(transacao.type)) {
      resultado.push({ id, tipo: "revisao", motivo: "dados_incompletos" });
      continue;
    }
    const credito = transacao.type === "CREDIT";
    if (valor === null || (valor > 0) !== (conta.type === "BANK" ? credito : !credito)) {
      resultado.push({ id, tipo: "revisao", motivo: "sinal_inconsistente" });
      continue;
    }
    if (conta.type === "BANK" && ehSaqueCartaoPix(transacao.description)) {
      resultado.push({ id, tipo: "revisao", motivo: "natureza_nao_confirmada" });
      continue;
    }
    candidatos.set(id, {
      conta, transacao, lancamento: { id, contaId: conta.id, data, centavos, descricao: transacao.description?.trim() || "Movimento bancário", ...instanteDe(transacao.date) },
      documentoOrigem: documento(transacao.paymentData?.payer),
      documentoDestino: documento(transacao.paymentData?.receiver),
    });
  }

  const bancos = [...candidatos.values()].filter(({ conta }) => conta.type === "BANK");
  const saidas = bancos.filter(({ transacao }) => transacao.type === "DEBIT");
  const entradas = bancos.filter(({ transacao }) => transacao.type === "CREDIT");
  const creditosPareados = new Set<string>();
  const destinosPorDebito = new Map(saidas.map((saida) => [saida.transacao.id, entradas.filter((entrada) => corresponde(saida, entrada))]));
  const origensPorCredito = new Map<string, number>();
  const origensPorDocumento = new Set<string>(); // créditos com algum débito casado por documento ou referência
  for (const saida of saidas) {
    for (const entrada of destinosPorDebito.get(saida.transacao.id) ?? []) {
      origensPorCredito.set(entrada.transacao.id, (origensPorCredito.get(entrada.transacao.id) ?? 0) + 1);
      if (!viaHorario(saida, entrada)) origensPorDocumento.add(entrada.transacao.id);
    }
  }

  for (const saida of saidas) {
    const destinos = destinosPorDebito.get(saida.transacao.id) ?? [];
    const destino = destinos[0];
    if (!destino || destinos.length !== 1 || origensPorCredito.get(destino.transacao.id) !== 1) continue;
    candidatos.delete(saida.transacao.id);
    creditosPareados.add(destino.transacao.id);
    resultado.push({
      ...saida.lancamento, tipo: "transferencia", contaDestinoId: destino.conta.id, idDestino: destino.transacao.id,
      ...(viaHorario(saida, destino) && { pareadoPorHorario: true as const }),
    });
  }

  for (const [id, dados] of candidatos) {
    if (creditosPareados.has(id)) continue;
    const { transacao, lancamento, conta } = dados;
    const operacao = transacao.operationType ?? "";
    const credito = transacao.type === "CREDIT";
    if (conta.type === "CREDIT") {
      const fatura = transacao.creditCardMetadata?.billId;
      if (transacao.status === "PENDING") resultado.push({ ...lancamento, tipo: "evidencia_pagamento_cartao", ...(fatura && { fatura }) });
      else if (!fatura) resultado.push({ id, tipo: "revisao", motivo: "sem_fatura" });
      else if (credito && operacao === "PAGAMENTO_FATURA") resultado.push({ ...lancamento, tipo: "pagamento_cartao", fatura });
      else resultado.push({ ...lancamento, tipo: "gasto", fatura, centavos: credito ? -lancamento.centavos : lancamento.centavos });
    } else if (pertenceAoTitular(dados) || origensPorDocumento.has(id) ||
        (destinosPorDebito.get(id) ?? []).some((destino) => !viaHorario(dados, destino))) {
      resultado.push({ id, tipo: "revisao", motivo: "transferencia_sem_par_unico" });
    } else if (["OPERACAO_CREDITO", "RESGATE_APLIC_FINANCEIRA", "APLIC_FINANCEIRA", "PORTABILIDADE_SALARIO", "TRANSFERENCIA_MESMA_INSTITUICAO"].includes(operacao)) {
      resultado.push({ id, tipo: "revisao", motivo: "natureza_financeira_especial" });
    } else if (!credito && operacao === "PIX" && !dados.documentoDestino) {
      // Sem favorecido identificado: só vira lançamento se a conciliação de cartão o parear; senão volta para revisão.
      resultado.push({ ...lancamento, tipo: "gasto", naoConfirmado: true });
    } else if ((operacao === "PIX" && (!dados.documentoOrigem || !dados.documentoDestino)) || (credito && !["PIX", "FOLHA_PAGAMENTO", "DEPOSITO", "RENDIMENTO_APLIC_FINANCEIRA"].includes(operacao))) {
      resultado.push({ id, tipo: "revisao", motivo: "natureza_nao_confirmada" });
    } else {
      resultado.push({ ...lancamento, tipo: credito ? "receita" : "gasto", ...(!credito && dados.documentoDestino && { favorecido: dados.documentoDestino }) });
    }
  }
  return resultado;
}
