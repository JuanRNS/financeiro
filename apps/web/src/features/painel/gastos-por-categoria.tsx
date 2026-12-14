"use client";

import { formatarCentavos } from "@financeiro/shared";
import type { PainelMes } from "@financeiro/shared";
import { Bar, BarChart, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Vazio } from "@/components/estados";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dinheiro } from "@/components/valor";

type Item = PainelMes["gastosPorCategoria"][number];

const ALTURA_BARRA = 34;

export function GastosPorCategoria({ itens, className }: { itens: Item[]; className?: string }) {
  const ordenados = [...itens].sort((a, b) => b.totalCentavos - a.totalCentavos);
  const total = ordenados.reduce((soma, item) => soma + item.totalCentavos, 0);

  return (
    <Card className={className}>
      <CardHeader>
        <CardTitle>Gastos por categoria</CardTitle>
        <CardDescription>Previstos e confirmados no mês.</CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4">
        {ordenados.length === 0 ? (
          <Vazio>Nenhum gasto neste mês.</Vazio>
        ) : (
          <>
            <div aria-hidden="true" style={{ height: ordenados.length * ALTURA_BARRA + 8 }}>
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={ordenados} layout="vertical" margin={{ top: 0, right: 8, bottom: 0, left: 0 }} accessibilityLayer={false}>
                  <XAxis type="number" hide />
                  <YAxis
                    type="category"
                    dataKey="categoria"
                    width={112}
                    tickLine={false}
                    axisLine={false}
                    tick={{ fill: "var(--muted-foreground)", fontSize: 12 }}
                  />
                  <Tooltip
                    cursor={{ fill: "var(--muted)" }}
                    formatter={(valor) => [formatarCentavos(Number(valor)), "Total"]}
                    contentStyle={{ background: "var(--popover)", border: "1px solid var(--border)", borderRadius: 8, color: "var(--popover-foreground)" }}
                  />
                  <Bar dataKey="totalCentavos" radius={[0, 4, 4, 0]} barSize={18}>
                    {ordenados.map((item) => (
                      <Cell key={item.categoria} fill={item.cor} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
            <ul className="grid gap-1.5 text-sm" aria-label="Valores por categoria">
              {ordenados.map((item) => (
                <li key={item.categoria} className="flex items-center gap-2">
                  <span className="size-2.5 shrink-0 rounded-full" style={{ background: item.cor }} aria-hidden="true" />
                  <span className="flex-1 truncate">{item.categoria}</span>
                  <span className="valor w-12 text-xs text-muted-foreground">{Math.round((item.totalCentavos / total) * 100)}%</span>
                  <Dinheiro centavos={item.totalCentavos} className="w-28" />
                </li>
              ))}
            </ul>
          </>
        )}
      </CardContent>
    </Card>
  );
}
