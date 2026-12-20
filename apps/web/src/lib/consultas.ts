"use client";

import type { FaturasPluggy } from "@financeiro/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "./api";
import type { Categoria, Conta, Fatura } from "./tipos";

export const chaves = {
  contas: ["contas"],
  categorias: ["categorias"],
  painel: (mes: string) => ["painel", mes],
  lancamentos: (mes: string, contaId: string) => ["lancamentos", mes, contaId],
  faturas: ["faturas"],
  fatura: (id: string) => ["fatura", id],
  parcelamentos: ["parcelamentos"],
  recorrencias: ["recorrencias"],
  receitas: ["receitas"],
} as const;

export function useContas() {
  return useQuery({ queryKey: chaves.contas, queryFn: () => api.obter<Conta[]>("accounts") });
}

export function useCategorias() {
  return useQuery({ queryKey: chaves.categorias, queryFn: () => api.obter<Categoria[]>("categories") });
}

export function useFaturas() {
  return useQuery({ queryKey: chaves.faturas, queryFn: () => api.obter<Fatura[]>("invoices") });
}

export function useFaturasPluggy() {
  return useQuery({ queryKey: ["pluggy", "faturas"], queryFn: () => api.obter<FaturasPluggy>("pluggy/faturas") });
}

/** Mutação que, ao dar certo, invalida todas as consultas: saldos, faturas e painel dependem de tudo. */
export function useAcao<E, R>(executar: (entrada: E) => Promise<R>, aoConcluir?: (resultado: R) => void) {
  const cliente = useQueryClient();
  return useMutation({
    mutationFn: executar,
    onSuccess: async (resultado) => {
      await cliente.invalidateQueries();
      aoConcluir?.(resultado);
    },
  });
}

export function nomeDe(lista: { id: string; nome: string }[] | undefined, id: string | null): string {
  if (id === null) return "—";
  return lista?.find((item) => item.id === id)?.nome ?? "—";
}
