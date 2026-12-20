"use client";

import type { PainelMes } from "@financeiro/shared";
import { Vazio } from "@/components/estados";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dinheiro } from "@/components/valor";
import { usePrivacidade } from "@/components/preferencias/preferencias";

type Item = PainelMes["gastosPorCategoria"][number];
const PERCENTUAL = new Intl.NumberFormat("pt-BR", { style: "percent", maximumFractionDigits: 1 });

export function GastosPorCategoria({ itens, className }: { itens: Item[]; className?: string }) {
  const oculto = usePrivacidade();
  const ordenados = [...itens].sort((a, b) => b.totalCentavos - a.totalCentavos);
  const total = ordenados.reduce((soma, item) => soma + item.totalCentavos, 0);
  const positivos = ordenados.filter(({ totalCentavos }) => totalCentavos > 0);

  return (
    <Card className={className}>
      <CardHeader>
        <CardTitle>Gastos por categoria</CardTitle>
        <CardDescription>Distribuição dos gastos previstos e confirmados.</CardDescription>
      </CardHeader>
      <CardContent>
        {ordenados.length === 0 ? <Vazio>Nenhum gasto neste mês.</Vazio> : (
          <ul className="grid gap-4" aria-label="Valores por categoria">
            {ordenados.map((item) => {
              const parcela = total > 0 ? item.totalCentavos / total : 0;
              const percentual = positivos.includes(item) ? parcela : 0;
              return (
                <li key={item.categoria} className="grid min-w-0 gap-2">
                  <div className="flex min-w-0 items-center justify-between gap-3">
                    <span className="flex min-w-0 items-center gap-2 font-medium">
                      <span aria-hidden="true" className="size-2.5 shrink-0 rounded-sm" style={{ background: item.cor }} />
                      <span className="break-words">{item.categoria}</span>
                    </span>
                    <Dinheiro centavos={item.totalCentavos} className="shrink-0 text-sm font-medium" />
                  </div>
                  <div className="flex items-center gap-3">
                    <div className="h-1.5 min-w-0 flex-1 overflow-hidden rounded-full bg-muted" aria-hidden="true">
                      <div className="h-full rounded-full" style={{ width: oculto ? "0%" : `${Math.max(0, Math.min(percentual * 100, 100))}%`, backgroundColor: item.cor }} />
                    </div>
                    {!oculto && <span className="valor w-12 text-right text-xs text-muted-foreground">{PERCENTUAL.format(percentual)}</span>}
                    {oculto && <span className="sr-only">Percentual oculto</span>}
                  </div>
                </li>
              );
            })}
            {total === 0 && <li className="text-sm text-muted-foreground">Percentuais indisponíveis sem valores positivos.</li>}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
