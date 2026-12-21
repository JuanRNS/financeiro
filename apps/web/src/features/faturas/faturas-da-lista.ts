import { mesDe } from "@financeiro/shared";
import type { FaturasPluggy } from "@financeiro/shared";
import type { Fatura } from "@/lib/tipos";

type FaturaBancaria = FaturasPluggy["cartoes"][number]["faturas"][number];

type LinhaFatura = {
  chave: string;
  contaId: string;
  mesReferencia: string;
  vencimento: string;
  fechamento: string | null;
  totalCentavos: number;
  interna?: Fatura;
  banco?: FaturaBancaria;
};

function chaveDeCiclo(contaId: string, vencimento: string) {
  return JSON.stringify([contaId, vencimento]);
}

export function faturasDaLista(internas: Fatura[], cartoes: FaturasPluggy["cartoes"]): LinhaFatura[] {
  const porCiclo = new Map<string, Fatura[]>();
  for (const fatura of internas) {
    const chave = chaveDeCiclo(fatura.accountId, fatura.dataVencimento);
    const ciclo = porCiclo.get(chave) ?? [];
    ciclo.push(fatura);
    porCiclo.set(chave, ciclo);
  }

  const ciclosBancarios = new Map<string, number>();
  for (const cartao of cartoes) {
    for (const { vencimento } of cartao.faturas) {
      const chave = chaveDeCiclo(cartao.id, vencimento);
      ciclosBancarios.set(chave, (ciclosBancarios.get(chave) ?? 0) + 1);
    }
  }
  const associadas = new Set<string>();
  const linhas = cartoes.flatMap((cartao) => cartao.faturas.map((banco): LinhaFatura => {
    const ciclo = chaveDeCiclo(cartao.id, banco.vencimento);
    const candidatas = porCiclo.get(ciclo);
    const candidata = candidatas?.length === 1 && ciclosBancarios.get(ciclo) === 1 ? candidatas[0] : undefined;
    const interna = candidata && (!banco.fechamento || candidata.dataFechamento === banco.fechamento) ? candidata : undefined;
    if (interna) associadas.add(interna.id);
    return {
      chave: `banco:${cartao.id}:${banco.id}`, contaId: cartao.id,
      mesReferencia: interna?.mesReferencia ?? mesDe(banco.vencimento),
      vencimento: banco.vencimento, fechamento: banco.fechamento ?? interna?.dataFechamento ?? null,
      totalCentavos: banco.totalCentavos, banco, ...(interna && { interna }),
    };
  }));

  for (const interna of internas) {
    if (associadas.has(interna.id)) continue;
    linhas.push({ chave: `local:${interna.id}`, contaId: interna.accountId, mesReferencia: interna.mesReferencia,
      vencimento: interna.dataVencimento, fechamento: interna.dataFechamento, totalCentavos: interna.totalCentavos, interna });
  }
  return linhas.sort((a, b) => b.vencimento.localeCompare(a.vencimento) || a.chave.localeCompare(b.chave));
}
