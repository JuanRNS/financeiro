"use client";

import { formatarCentavos } from "@financeiro/shared";
import type { PainelMes } from "@financeiro/shared";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Vazio } from "@/components/estados";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dinheiro } from "@/components/valor";

const EIXO = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL", notation: "compact", maximumFractionDigits: 1 });
const SERIES = [
  { chave: "realizado", rotulo: "Realizado", cor: "var(--primary)" },
  { chave: "previsto", rotulo: "Previsto", cor: "var(--aviso)" },
] as const;

export function FluxoDoMes({ painel }: { painel: PainelMes }) {
  const dados = [
    { tipo: "Receitas", realizado: painel.receitas.recebidasCentavos, previsto: painel.receitas.previstasCentavos },
    { tipo: "Gastos", realizado: painel.gastos.confirmadosCentavos, previsto: painel.gastos.previstosCentavos },
  ];

  return (
    <Card>
      <CardHeader>
        <CardTitle>Receitas e gastos</CardTitle>
        <CardDescription>O que já foi recebido ou confirmado e o que está previsto.</CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4">
        {dados.every(({ realizado, previsto }) => realizado === 0 && previsto === 0) ? (
          <Vazio>Nenhuma receita ou gasto neste mês.</Vazio>
        ) : (
          <>
            <div className="h-60 min-w-0" aria-hidden="true">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={dados} margin={{ top: 8, right: 8, left: 0, bottom: 0 }} accessibilityLayer={false} barGap={6}>
                  <CartesianGrid vertical={false} stroke="var(--border)" strokeDasharray="3 4" />
                  <XAxis dataKey="tipo" tickLine={false} axisLine={false} tick={{ fill: "var(--muted-foreground)", fontSize: 12 }} />
                  <YAxis width={78} tickLine={false} axisLine={false} tickFormatter={(valor: number) => EIXO.format(valor / 100)}
                    tick={{ fill: "var(--muted-foreground)", fontSize: 11 }} />
                  <Tooltip cursor={{ fill: "var(--muted)" }} formatter={(valor) => formatarCentavos(Number(valor))}
                    contentStyle={{ background: "var(--popover)", color: "var(--popover-foreground)", border: "1px solid var(--border)", borderRadius: 8 }}
                    itemStyle={{ color: "var(--popover-foreground)" }} />
                  {SERIES.map(({ chave, rotulo, cor }) => (
                    <Bar key={chave} dataKey={chave} name={rotulo} fill={cor} maxBarSize={46} radius={[5, 5, 0, 0]} animationDuration={650} />
                  ))}
                </BarChart>
              </ResponsiveContainer>
            </div>
            <dl className="grid grid-cols-2 gap-3 border-t pt-3 text-sm">
              {SERIES.map(({ chave, rotulo, cor }) => (
                <div key={chave} className="min-w-0">
                  <dt className="mb-1 flex items-center gap-2 font-medium">
                    <span aria-hidden="true" className="size-2 rounded-full" style={{ backgroundColor: cor }} />{rotulo}
                  </dt>
                  {dados.map((grupo) => (
                    <dd key={grupo.tipo} className="flex flex-wrap justify-between gap-x-2 gap-y-0 text-xs leading-6">
                      <span className="text-muted-foreground">{grupo.tipo}</span>
                      <Dinheiro centavos={grupo[chave]} />
                    </dd>
                  ))}
                </div>
              ))}
            </dl>
          </>
        )}
      </CardContent>
    </Card>
  );
}
