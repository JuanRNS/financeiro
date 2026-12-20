"use client";

import { formatarCentavos } from "@financeiro/shared";
import type { PainelMes } from "@financeiro/shared";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Vazio } from "@/components/estados";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dinheiro } from "@/components/valor";
import { usePrivacidade } from "@/components/preferencias/preferencias";

const EIXO = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL", notation: "compact", maximumFractionDigits: 1 });
const SERIES = [
  { chave: "realizado", rotulo: "Realizado", cor: "var(--chart-1)" },
  { chave: "previsto", rotulo: "Previsto", cor: "var(--chart-4)" },
] as const;

export function FluxoDoMes({ painel }: { painel: PainelMes }) {
  const oculto = usePrivacidade();
  const dados = [
    { tipo: "Receitas", realizado: painel.receitas.recebidasCentavos, previsto: painel.receitas.previstasCentavos },
    { tipo: "Gastos", realizado: painel.gastos.confirmadosCentavos, previsto: painel.gastos.previstosCentavos },
  ];

  return (
    <Card className="min-w-0">
      <CardHeader>
        <CardTitle>Receitas e gastos</CardTitle>
        <CardDescription>Valores recebidos ou confirmados e valores ainda previstos.</CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4">
        {dados.every(({ realizado, previsto }) => realizado === 0 && previsto === 0) ? (
          <Vazio>Nenhuma receita ou gasto neste mês.</Vazio>
        ) : (
          <>
            {!oculto && (
              <div className="h-48 min-w-0" aria-label="Gráfico de valores realizados e previstos" role="group">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={dados} margin={{ top: 8, right: 4, left: 2, bottom: 0 }} accessibilityLayer barGap={8} aria-label="Receitas e gastos por situação">
                    <CartesianGrid vertical={false} stroke="var(--border)" strokeDasharray="3 4" />
                    <XAxis dataKey="tipo" tickLine={false} axisLine={false} tick={{ fill: "var(--muted-foreground)", fontSize: 12 }} />
                    <YAxis width={72} tickLine={false} axisLine={false} tickFormatter={(valor: number) => EIXO.format(valor / 100)}
                      tick={{ fill: "var(--muted-foreground)", fontSize: 10 }} />
                    <Tooltip cursor={{ fill: "var(--muted)" }} formatter={(valor) => formatarCentavos(Number(valor))}
                      contentStyle={{ background: "var(--popover)", color: "var(--popover-foreground)", border: "1px solid var(--border)", borderRadius: 8 }}
                      itemStyle={{ color: "var(--popover-foreground)" }} />
                    {SERIES.map(({ chave, rotulo, cor }) => (
                      <Bar key={chave} dataKey={chave} name={rotulo} fill={cor} maxBarSize={46} isAnimationActive={false} radius={[5, 5, 0, 0]} />
                    ))}
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
            <div className="grid grid-cols-2 gap-4 border-t pt-3 text-sm" aria-label="Valores por situação">
              {SERIES.map(({ chave, rotulo, cor }) => (
                <div key={chave} className="grid content-start gap-2">
                  <h3 className="flex items-center gap-2 font-medium">
                    <span aria-hidden="true" className="size-2.5 rounded-sm" style={{ backgroundColor: cor }} />{rotulo}
                  </h3>
                  <dl className="grid gap-2">{dados.map((grupo) => (
                    <div key={grupo.tipo} className="grid gap-0.5">
                      <dt className="text-xs text-muted-foreground">{grupo.tipo}</dt>
                      <dd><Dinheiro centavos={grupo[chave]} /></dd>
                    </div>
                  ))}</dl>
                </div>
              ))}
            </div>
          </>
        )}
      </CardContent>
    </Card>
  );
}
