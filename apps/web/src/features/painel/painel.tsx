"use client";

import type { PainelMes } from "@financeiro/shared";
import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { ArrowRightIcon, HandCoinsIcon, ListChecksIcon } from "lucide-react";
import { useState } from "react";
import { Cabecalho } from "@/components/cabecalho";
import { Consulta, Vazio } from "@/components/estados";
import { SeletorMes, useMesDaUrl } from "@/components/seletor-mes";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ValorLancamento } from "@/components/valor";
import { api } from "@/lib/api";
import { chaves, nomeDe, useContas } from "@/lib/consultas";
import { formatarData, nomeDoMes } from "@/lib/formatos";
import type { Lancamento } from "@/lib/tipos";
import { Compromissos } from "./compromissos";
import { CaixaDoMes } from "./caixa-do-mes";
import { FaturasAbertas } from "./faturas-abertas";
import { GastosPorCategoria } from "./gastos-por-categoria";
import { FluxoDoMes } from "./fluxo-do-mes";
import { Totais } from "./totais";

function UltimosLancamentos({ mes }: { mes: string }) {
  const contas = useContas();
  const consulta = useQuery({
    queryKey: chaves.lancamentos(mes, ""),
    queryFn: () => api.obter<Lancamento[]>(`transactions?${new URLSearchParams({ mes })}`),
  });
  const itens = consulta.data?.filter((item) => item.status !== "cancelada")
    .slice().sort((a, b) => b.dataCompra.localeCompare(a.dataCompra)).slice(0, 5) ?? [];

  return (
    <Card className="min-w-0">
      <CardHeader className="flex flex-wrap items-start justify-between gap-2">
        <div className="grid gap-1">
          <CardTitle className="flex items-center gap-2 text-base"><ListChecksIcon className="size-4 text-muted-foreground" aria-hidden="true" />Últimos lançamentos</CardTitle>
          <CardDescription>Movimentos recentes desta competência.</CardDescription>
        </div>
        <Button variant="ghost" size="sm" asChild><Link href={`/lancamentos?mes=${encodeURIComponent(mes)}`}>Ver todos<ArrowRightIcon aria-hidden="true" /></Link></Button>
      </CardHeader>
      <CardContent>
        {consulta.error || contas.error ? <p role="alert" className="text-sm text-destructive">Não foi possível consultar os lançamentos.</p>
          : !consulta.data || !contas.data ? <p role="status" className="text-sm text-muted-foreground">Carregando lançamentos…</p>
            : itens.length === 0 ? <Vazio>Nenhum lançamento nesta competência.</Vazio>
              : <ul className="grid divide-y divide-border" aria-label="Lançamentos recentes">
                {itens.map((item) => (
                  <li key={item.id} className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 py-3 first:pt-0 last:pb-0">
                    <span className="min-w-0 break-words font-medium">{item.descricao}</span>
                    <ValorLancamento centavos={item.valorCentavos} tipo={item.tipo} className="text-sm" />
                    <span className="flex min-w-0 flex-wrap gap-x-2 text-xs text-muted-foreground">
                      <span>{formatarData(item.dataCompra)}</span><span>{nomeDe(contas.data, item.accountId)}</span>
                      {item.status === "prevista" && <Badge variant="outline">Previsto</Badge>}
                    </span>
                  </li>
                ))}
              </ul>}
      </CardContent>
    </Card>
  );
}

function ReceitasPrevistas() {
  const consulta = useQuery({
    queryKey: chaves.receitas,
    queryFn: () => api.obter<Lancamento[]>("incomes?status=prevista"),
  });
  const contas = useContas();
  const proximas = consulta.data?.filter((item) => item.status === "prevista")
    .slice().sort((a, b) => a.dataCompra.localeCompare(b.dataCompra)).slice(0, 4) ?? [];

  return (
    <Card className="min-w-0">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base"><HandCoinsIcon className="size-4 text-receita" aria-hidden="true" />Receitas previstas</CardTitle>
        <CardDescription>Entradas futuras que ainda aguardam confirmação.</CardDescription>
      </CardHeader>
      <CardContent>
        {consulta.error || contas.error ? <p role="alert" className="text-sm text-destructive">Não foi possível consultar as receitas previstas.</p>
          : !consulta.data || !contas.data ? <p role="status" className="text-sm text-muted-foreground">Carregando receitas previstas…</p>
            : proximas.length === 0 ? <Vazio>Nenhuma receita prevista no momento.</Vazio>
              : <ul className="grid divide-y divide-border" aria-label="Próximas receitas previstas">
                {proximas.map((item) => (
                  <li key={item.id} className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 py-3 first:pt-0 last:pb-0">
                    <span className="min-w-0 break-words font-medium">{item.descricao}</span>
                    <ValorLancamento centavos={item.valorCentavos} tipo="receita" className="text-sm" />
                    <span className="flex min-w-0 flex-wrap gap-x-2 text-xs text-muted-foreground">
                      <span>{formatarData(item.dataCompra)}</span><span>{nomeDe(contas.data, item.accountId)}</span>
                      <Badge variant="outline">Prevista</Badge>
                    </span>
                  </li>
                ))}
              </ul>}
      </CardContent>
    </Card>
  );
}

function VisaoDoMes({ painel, abaCompromissos, mudarAbaCompromissos }: {
  painel: PainelMes;
  abaCompromissos: string;
  mudarAbaCompromissos: (aba: string) => void;
}) {
  return (
    <section aria-label={`Visão financeira de ${nomeDoMes(painel.mes)}`} className="grid min-w-0 grid-cols-1 gap-4 xl:grid-cols-2">
      <Totais painel={painel} />
      <CaixaDoMes caixa={painel.caixa} />
      <FaturasAbertas faturas={painel.faturasAbertas} />
      <UltimosLancamentos mes={painel.mes} />
      <GastosPorCategoria itens={painel.gastosPorCategoria} />
      <ReceitasPrevistas />
      <Compromissos painel={painel} aba={abaCompromissos} mudarAba={mudarAbaCompromissos} />
      <FluxoDoMes painel={painel} />
    </section>
  );
}

export function Painel() {
  const [mes, mudarMes] = useMesDaUrl();
  const [abaCompromissos, mudarAbaCompromissos] = useState("compras");
  const consulta = useQuery({
    queryKey: chaves.painel(mes),
    queryFn: () => api.obter<PainelMes>(`dashboard?mes=${mes}`),
  });

  return (
    <>
      <Cabecalho titulo="Painel">
        <SeletorMes mes={mes} aoMudar={mudarMes} />
      </Cabecalho>
      <Consulta consulta={consulta}>
        {(painel) => <VisaoDoMes key={painel.mes} painel={painel} abaCompromissos={abaCompromissos} mudarAbaCompromissos={mudarAbaCompromissos} />}
      </Consulta>
    </>
  );
}
