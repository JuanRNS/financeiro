"use client";

import type { PainelMes } from "@financeiro/shared";
import { useQuery } from "@tanstack/react-query";
import { CalendarClockIcon } from "lucide-react";
import Link from "next/link";
import { Tabs } from "radix-ui";
import { AlertaErro, Carregando } from "@/components/estados";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dinheiro } from "@/components/valor";
import { useCompras } from "@/features/compras/use-compras";
import { api } from "@/lib/api";
import { chaves } from "@/lib/consultas";
import { formatarData, nomeDoMes } from "@/lib/formatos";
import type { Lancamento } from "@/lib/tipos";

const ESTILO_ABA = "min-h-11 min-w-0 rounded-lg px-2 py-2 text-sm leading-tight font-medium text-muted-foreground hover:text-foreground data-[state=active]:bg-accent data-[state=active]:text-accent-foreground";

function UltimasCompras() {
  const { cartoes, compras, carregando, erroContas, falhas } = useCompras();

  return (
    <div className="grid gap-3">
      <AlertaErro erro={erroContas} />
      {falhas.length > 0 && <p role="alert" className="text-sm text-destructive">Não foi possível consultar: {falhas.join(", ")}.</p>}
      {compras.length > 0 ? (
        <ul className="divide-y" aria-label="Últimas compras nos cartões conectados">
          {compras.slice(0, 5).map((compra) => (
            <li key={`${compra.cartaoId}:${compra.id}`} className="grid grid-cols-[minmax(0,1fr)_minmax(0,auto)] items-start gap-3 py-2.5">
              <div className="min-w-0">
                <span className="font-medium wrap-anywhere">{compra.descricao ?? "Compra no cartão"}</span>
                <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
                  <span>{formatarData(compra.data)}</span>
                  <span className="wrap-anywhere">{compra.cartao}</span>
                  {compra.pendente && <Badge variant="outline">Pendente</Badge>}
                </div>
              </div>
              <Dinheiro centavos={compra.valorCentavos} moeda={compra.moeda} className="font-medium" />
            </li>
          ))}
        </ul>
      ) : carregando ? (
        <Carregando rotulo="Consultando compras dos cartões…" />
      ) : !erroContas && falhas.length === 0 && (
        <p className="py-2 text-sm text-muted-foreground">
          {cartoes.length === 0 ? "Nenhum cartão conectado disponível." : "Nenhuma compra encontrada nos últimos 60 dias."}
        </p>
      )}
      <Button variant="link" size="sm" className="justify-self-start px-0" asChild>
        <Link href="/compras">Ver todas as compras</Link>
      </Button>
    </div>
  );
}

function CompromissosDoMes({ painel }: { painel: PainelMes }) {
  const mes = painel.mes;
  const consulta = useQuery({
    queryKey: chaves.lancamentos(mes, ""),
    queryFn: () => api.obter<Lancamento[]>(`transactions?${new URLSearchParams({ mes })}`),
  });
  const gastos = (consulta.data ?? [])
    .filter(({ tipo, status }) => tipo === "gasto" && status !== "cancelada")
    .sort((a, b) => b.dataCompra.localeCompare(a.dataCompra));
  const grupos = [
    { titulo: "Recorrências", href: "/recorrencias", valor: painel.recorrenciasDoMesCentavos, itens: gastos.filter((item) => item.recurrenceId) },
    { titulo: "Parcelas", href: "/parcelamentos", valor: painel.parcelasDoMesCentavos, itens: gastos.filter((item) => item.installmentPurchaseId) },
  ];

  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <p className="text-sm text-muted-foreground">{nomeDoMes(mes)} · Já incluídas nos gastos</p>
        <Dinheiro centavos={painel.parcelasDoMesCentavos + painel.recorrenciasDoMesCentavos} className="text-lg font-semibold" />
      </div>
      <AlertaErro erro={consulta.error} />
      {consulta.isPending && <Carregando rotulo="Consultando compromissos do mês…" />}
      {grupos.map(({ titulo, href, valor, itens }) => (
        <section key={href} aria-label={titulo} className="grid gap-1 border-t pt-3">
          <div className="flex flex-wrap items-center justify-between gap-x-3">
            <h3 className="font-medium">{titulo}</h3>
            <Dinheiro centavos={valor} className="font-medium" />
          </div>
          {itens.length > 0 && (
            <ul className="grid gap-2 py-1">
              {itens.slice(0, 3).map((item) => (
                <li key={item.id} className="grid grid-cols-[minmax(0,1fr)_minmax(0,auto)] items-start gap-2 text-sm">
                  <span className="min-w-0 text-muted-foreground wrap-anywhere">{item.descricao}</span>
                  <Dinheiro centavos={item.valorCentavos} />
                </li>
              ))}
            </ul>
          )}
          <Button variant="link" size="sm" className="justify-self-start px-0" asChild>
            <Link href={href}>{`Ver ${titulo.toLocaleLowerCase("pt-BR")}`}</Link>
          </Button>
        </section>
      ))}
    </div>
  );
}

export function Compromissos({ painel, aba, mudarAba }: { painel: PainelMes; aba: string; mudarAba: (aba: string) => void }) {
  return (
    <Card className="min-w-0">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <CalendarClockIcon className="size-4 text-aviso" aria-hidden="true" />Compras e compromissos
        </CardTitle>
      </CardHeader>
      <CardContent>
        <Tabs.Root value={aba} onValueChange={mudarAba}>
          <Tabs.List aria-label="Compras e compromissos" className="mb-4 grid grid-cols-2 gap-1 rounded-xl bg-background-secondary p-1">
            <Tabs.Trigger value="compras" className={ESTILO_ABA}>Últimas compras</Tabs.Trigger>
            <Tabs.Trigger value="compromissos" className={ESTILO_ABA}>Recorrências e parcelas</Tabs.Trigger>
          </Tabs.List>
          <Tabs.Content value="compras" className="rounded-lg">
            <UltimasCompras />
          </Tabs.Content>
          <Tabs.Content value="compromissos" className="rounded-lg">
            <CompromissosDoMes painel={painel} />
          </Tabs.Content>
        </Tabs.Root>
      </CardContent>
    </Card>
  );
}
