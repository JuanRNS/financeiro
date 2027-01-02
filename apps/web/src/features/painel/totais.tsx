import type { PainelMes } from "@financeiro/shared";
import { TrendingDownIcon, TrendingUpIcon } from "lucide-react";
import type { ReactNode } from "react";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Dinheiro } from "@/components/valor";

function Linha({ rotulo, centavos }: { rotulo: string; centavos: number }) {
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 text-sm">
      <dt className="text-muted-foreground">{rotulo}</dt>
      <dd><Dinheiro centavos={centavos} /></dd>
    </div>
  );
}

function CartaoTotal({ titulo, icone, centavos, children }: {
  titulo: string;
  icone: ReactNode;
  centavos: number;
  children: ReactNode;
}) {
  return (
    <Card className="min-w-0 gap-3">
      <CardHeader className="gap-2">
        <h2 className="flex items-center gap-2 text-sm font-medium text-muted-foreground">{icone}{titulo}</h2>
        <Dinheiro centavos={centavos} className="text-left text-[clamp(1.25rem,2.3vw,1.75rem)] font-semibold tracking-tight" />
      </CardHeader>
      <CardContent><dl className="grid gap-2 border-t pt-3">{children}</dl></CardContent>
    </Card>
  );
}

export function Totais({ painel }: { painel: PainelMes }) {
  const { receitas, gastos } = painel;
  return (
    <section aria-label="Totais do mês" className="grid min-w-0 gap-4 xl:col-span-2 xl:grid-cols-subgrid">
      <Card className="relative isolate min-w-0 overflow-hidden border-0 bg-linear-to-br from-hero-start to-hero-end text-hero-text">
        <div aria-hidden="true" className="pointer-events-none absolute -top-24 -right-16 size-80 rounded-[45%] border border-hero-muted/15" />
        <div aria-hidden="true" className="pointer-events-none absolute -top-14 -right-16 size-64 rounded-[45%] border border-hero-muted/15" />
        <div aria-hidden="true" className="pointer-events-none absolute -top-4 -right-20 size-56 rounded-[45%] border border-hero-muted/15" />
        <CardHeader className="relative gap-2">
          <h2 className="text-sm font-medium text-hero-muted">{painel.caixa.periodo === "historico" ? "Saldo final histórico" : "Saldo final projetado"}</h2>
          {painel.caixa.saldoFinalCentavos === null
            ? <p className="text-left text-lg font-semibold">Indisponível</p>
            : <Dinheiro centavos={painel.caixa.saldoFinalCentavos} className="text-left text-[clamp(1.75rem,4vw,2.25rem)] leading-tight font-bold tracking-tight" />}
          <p className="max-w-80 text-sm leading-relaxed text-hero-muted">
            {painel.caixa.periodo === "historico" ? "Saldo apurado ao fim do mês." : painel.caixa.periodo === "atual" ? "Projeção até o fim do mês, considerando os movimentos pendentes." : "Projeção do mês com o saldo transportado e os movimentos previstos."}
          </p>
        </CardHeader>
      </Card>
      <div className="grid min-w-0 gap-4 sm:grid-cols-[repeat(2,minmax(0,1fr))]">
        <CartaoTotal titulo="Receitas" icone={<TrendingUpIcon className="size-4 text-receita" aria-hidden="true" />}
          centavos={receitas.previstasCentavos + receitas.recebidasCentavos}>
          <Linha rotulo="Recebidas" centavos={receitas.recebidasCentavos} />
          <Linha rotulo="Previstas" centavos={receitas.previstasCentavos} />
        </CartaoTotal>
        <CartaoTotal titulo="Gastos" icone={<TrendingDownIcon className="size-4 text-gasto" aria-hidden="true" />}
          centavos={gastos.previstosCentavos + gastos.confirmadosCentavos}>
          <Linha rotulo="Confirmados" centavos={gastos.confirmadosCentavos} />
          <Linha rotulo="Previstos" centavos={gastos.previstosCentavos} />
        </CartaoTotal>
      </div>
    </section>
  );
}
