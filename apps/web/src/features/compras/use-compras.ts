"use client";

import type { ExtratoCartao } from "@financeiro/shared";
import { useQueries } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { useContas } from "@/lib/consultas";

export function useCompras(cartaoId = "") {
  const contas = useContas();
  const cartoes = (contas.data ?? []).filter((conta) => conta.ativo && conta.cartao?.extratoPluggy);
  const consultas = useQueries({ queries: cartoes.map((cartao) => ({
    queryKey: ["extrato-cartao", cartao.id],
    queryFn: () => api.obter<ExtratoCartao>(`accounts/${encodeURIComponent(cartao.id)}/extrato`),
  })) });

  const compras = consultas.flatMap((consulta, indice) => (consulta.data?.gastos ?? []).map((gasto) => ({
    ...gasto, cartaoId: cartoes[indice]!.id, cartao: cartoes[indice]!.nome,
  }))).filter((compra) => !cartaoId || compra.cartaoId === cartaoId)
    .sort((a, b) => b.data.localeCompare(a.data));

  return {
    cartoes,
    compras,
    erroContas: contas.error,
    falhas: consultas.flatMap((consulta, indice) => consulta.error ? [cartoes[indice]!.nome] : []),
    carregando: contas.isPending || consultas.some((consulta) => consulta.isPending),
    atualizando: contas.isFetching || consultas.some((consulta) => consulta.isFetching),
    atualizar: () => {
      void contas.refetch();
      consultas.forEach((consulta) => { void consulta.refetch(); });
    },
  };
}
