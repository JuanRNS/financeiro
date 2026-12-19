"use client";

import type { ExtratoCartao } from "@financeiro/shared";
import { useQueries } from "@tanstack/react-query";
import { RefreshCwIcon } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Cabecalho } from "@/components/cabecalho";
import { AlertaErro, Carregando, Vazio } from "@/components/estados";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { api } from "@/lib/api";
import { useContas } from "@/lib/consultas";
import { formatarData } from "@/lib/formatos";

export function Compras() {
  const contas = useContas();
  const cartoes = (contas.data ?? []).filter((conta) => conta.ativo && conta.cartao?.extratoPluggy);
  const [cartaoId, setCartaoId] = useState("");
  const consultas = useQueries({ queries: cartoes.map((cartao) => ({
    queryKey: ["extrato-cartao", cartao.id],
    queryFn: () => api.obter<ExtratoCartao>(`accounts/${encodeURIComponent(cartao.id)}/extrato`),
  })) });
  const compras = consultas.flatMap((consulta, indice) => (consulta.data?.gastos ?? []).map((gasto) => ({
    ...gasto, cartaoId: cartoes[indice]!.id, cartao: cartoes[indice]!.nome,
  }))).filter((compra) => !cartaoId || compra.cartaoId === cartaoId)
    .sort((a, b) => b.data.localeCompare(a.data));
  const carregando = contas.isPending || consultas.some((consulta) => consulta.isPending);
  const atualizando = contas.isFetching || consultas.some((consulta) => consulta.isFetching);
  const falhas = consultas.flatMap((consulta, indice) => consulta.error ? [cartoes[indice]!.nome] : []);

  return (
    <>
      <Cabecalho titulo="Compras" descricao="Lançamentos dos seus cartões conectados nos últimos 60 dias.">
        <Button variant="outline" disabled={atualizando} onClick={() => { void contas.refetch(); consultas.forEach((consulta) => void consulta.refetch()); }}>
          <RefreshCwIcon aria-hidden="true" /> {atualizando ? "Consultando…" : "Atualizar"}
        </Button>
      </Cabecalho>
      {contas.error && <AlertaErro erro={contas.error} />}
      {falhas.length > 0 && <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm text-destructive">Não foi possível consultar: {falhas.join(", ")}. Tente atualizar novamente.</p>}
      {carregando && <Carregando rotulo="Consultando compras dos cartões…" />}
      {!carregando && !contas.error && cartoes.length === 0 && <Vazio>Nenhum cartão conectado disponível. Confira suas <Link className="underline underline-offset-4" href="/contas">contas e cartões</Link>.</Vazio>}
      {cartoes.length > 0 && (
        <section aria-labelledby="lista-compras" className="grid gap-4">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div><h2 id="lista-compras" className="font-semibold">Lançamentos</h2><p className="text-sm text-muted-foreground">{compras.length} {compras.length === 1 ? "lançamento" : "lançamentos"} no período</p></div>
            <label className="grid gap-1 text-sm">Cartão<NativeSelect value={cartaoId} onChange={(evento) => setCartaoId(evento.target.value)}><NativeSelectOption value="">Todos os cartões</NativeSelectOption>{cartoes.map((cartao) => <NativeSelectOption key={cartao.id} value={cartao.id}>{cartao.nome}</NativeSelectOption>)}</NativeSelect></label>
          </div>
          {!carregando && compras.length === 0 ? <Vazio>Nenhuma compra encontrada no período para os cartões consultados.</Vazio> : compras.length > 0 && (
            <div className="overflow-hidden rounded-xl border bg-card">
              <Table>
                <TableHeader><TableRow><TableHead>Data</TableHead><TableHead>Descrição</TableHead><TableHead>Cartão</TableHead><TableHead className="text-right">Valor</TableHead></TableRow></TableHeader>
                <TableBody>{compras.map((compra) => <TableRow key={`${compra.cartaoId}:${compra.id}`}>
                  <TableCell className="whitespace-nowrap">{formatarData(compra.data)}</TableCell>
                  <TableCell className="whitespace-normal">{compra.descricao ?? "Compra no cartão"} {compra.pendente && <Badge variant="outline">Pendente</Badge>}</TableCell>
                  <TableCell className="whitespace-normal">{compra.cartao}</TableCell>
                  <TableCell className="text-right tabular-nums whitespace-nowrap">{new Intl.NumberFormat("pt-BR", { style: "currency", currency: compra.moeda }).format(compra.valorCentavos / 100)}</TableCell>
                </TableRow>)}</TableBody>
              </Table>
            </div>
          )}
          <p className="text-sm text-muted-foreground">Os dados dependem do compartilhamento e da atualização de cada banco. Lançamentos pendentes podem mudar.</p>
        </section>
      )}
    </>
  );
}
