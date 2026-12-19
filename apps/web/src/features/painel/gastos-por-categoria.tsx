"use client";

import { formatarCentavos } from "@financeiro/shared";
import type { PainelMes } from "@financeiro/shared";
import { Pie, PieChart, ResponsiveContainer, Tooltip } from "recharts";
import { Vazio } from "@/components/estados";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dinheiro } from "@/components/valor";

type Item = PainelMes["gastosPorCategoria"][number];

const PERCENTUAL = new Intl.NumberFormat("pt-BR", { style: "percent", maximumFractionDigits: 1 });

export function GastosPorCategoria({ itens, className }: { itens: Item[]; className?: string }) {
  const ordenados = [...itens].sort((a, b) => b.totalCentavos - a.totalCentavos);
  const total = ordenados.reduce((soma, item) => soma + item.totalCentavos, 0);

  const fatias = ordenados.filter(({ totalCentavos }) => totalCentavos > 0).map((item) => ({ ...item, fill: item.cor }));

  return (
    <Card className={className}>
      <CardHeader>
        <CardTitle>Gastos por categoria</CardTitle>
        <CardDescription>Previstos e confirmados no mês.</CardDescription>
      </CardHeader>
      <CardContent className="grid grid-cols-1 gap-4">
        {ordenados.length === 0 ? (
          <Vazio>Nenhum gasto neste mês.</Vazio>
        ) : (
          <>
            {fatias.length > 0 && (
              <div className="relative h-60 min-w-0" aria-hidden="true">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart accessibilityLayer={false}>
                    <Pie data={fatias} dataKey="totalCentavos" nameKey="categoria" innerRadius="65%" outerRadius="91%"
                      stroke="var(--card)" strokeWidth={2} animationDuration={650} />
                    <Tooltip
                      formatter={(valor, categoria) => [formatarCentavos(Number(valor)), categoria]}
                      contentStyle={{ background: "var(--popover)", border: "1px solid var(--border)", borderRadius: 8 }}
                      itemStyle={{ color: "var(--popover-foreground)" }}
                    />
                  </PieChart>
                </ResponsiveContainer>
                <div className="pointer-events-none absolute inset-0 grid place-content-center text-center">
                  <span className="text-xs text-muted-foreground">Total de gastos</span>
                  <Dinheiro centavos={total} className="text-center text-base font-semibold" />
                </div>
              </div>
            )}
            <ul className="grid grid-cols-[auto_minmax(0,1fr)_auto_auto] gap-x-2 gap-y-1.5 text-sm" aria-label="Valores por categoria">
              {ordenados.map((item) => (
                <li key={item.categoria} className="col-span-4 grid grid-cols-subgrid items-start">
                  <span className="mt-1.5 size-2.5 rounded-full" style={{ background: item.cor }} aria-hidden="true" />
                  <span className="wrap-anywhere">{item.categoria}</span>
                  <span className="valor text-xs/5 text-muted-foreground">{PERCENTUAL.format(total === 0 ? 0 : item.totalCentavos / total)}</span>
                  <Dinheiro centavos={item.totalCentavos} />
                </li>
              ))}
            </ul>
          </>
        )}
      </CardContent>
    </Card>
  );
}
