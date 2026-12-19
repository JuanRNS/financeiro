import type { PainelMes } from "@financeiro/shared";
import { cn } from "cn";
import { TrendingDownIcon, TrendingUpIcon } from "lucide-react";
import type { ReactNode } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dinheiro } from "@/components/valor";
import { NumeroAnimado } from "./numero-animado";

function Linha({ rotulo, centavos }: { rotulo: string; centavos: number }) {
  return (
    <div className="flex items-baseline justify-between gap-2 text-sm">
      <dt className="text-muted-foreground">{rotulo}</dt>
      <dd>
        <Dinheiro centavos={centavos} />
      </dd>
    </div>
  );
}

function CartaoTotal({ titulo, icone, centavos, classe, detalhe, destaque, children }: { destaque?: boolean; titulo: string; icone?: ReactNode; centavos: number; classe?: string; detalhe?: string; children?: ReactNode }) {
  return (
    <Card className={cn("min-w-0", destaque && "border-primary/25 bg-accent/50")}>
      <CardHeader>
        <CardDescription className="flex items-center gap-1.5">
          {icone}
          {titulo}
        </CardDescription>
        <CardTitle className={cn("valor text-left text-2xl font-semibold", classe)}><NumeroAnimado centavos={centavos} /></CardTitle>
      </CardHeader>
      {(children || detalhe) && (
        <CardContent>
          {children && <dl className="grid gap-1">{children}</dl>}
          {detalhe && <p className={cn("text-xs text-muted-foreground", children && "mt-2")}>{detalhe}</p>}
        </CardContent>
      )}
    </Card>
  );
}

export function Totais({ painel }: { painel: PainelMes }) {
  const { receitas, gastos } = painel;
  const saldo = painel.saldoProjetadoCentavos;
  return (
    <section aria-label="Totais do mês" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <CartaoTotal
        titulo="Saldo projetado"
        destaque
        centavos={saldo}
        classe={saldo < 0 ? "text-gasto" : "text-receita"}
        detalhe="Receitas (previstas e recebidas) menos gastos (previstos e confirmados)."
      />
      <CartaoTotal
        titulo="Receitas"
        icone={<TrendingUpIcon className="size-4 text-receita" aria-hidden="true" />}
        centavos={receitas.previstasCentavos + receitas.recebidasCentavos}
      >
        <Linha rotulo="Recebidas" centavos={receitas.recebidasCentavos} />
        <Linha rotulo="Previstas" centavos={receitas.previstasCentavos} />
      </CartaoTotal>
      <CartaoTotal
        titulo="Gastos"
        icone={<TrendingDownIcon className="size-4 text-gasto" aria-hidden="true" />}
        centavos={gastos.previstosCentavos + gastos.confirmadosCentavos}
      >
        <Linha rotulo="Confirmados" centavos={gastos.confirmadosCentavos} />
        <Linha rotulo="Previstos" centavos={gastos.previstosCentavos} />
      </CartaoTotal>
      <CartaoTotal titulo="Compromissos do mês" centavos={painel.parcelasDoMesCentavos + painel.recorrenciasDoMesCentavos} detalhe="Já incluídos nos gastos.">
        <Linha rotulo="Parcelas" centavos={painel.parcelasDoMesCentavos} />
        <Linha rotulo="Recorrências" centavos={painel.recorrenciasDoMesCentavos} />
      </CartaoTotal>
    </section>
  );
}
