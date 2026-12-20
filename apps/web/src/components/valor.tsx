"use client";

import { formatarCentavos } from "@financeiro/shared";
import type { TipoTransacao } from "@financeiro/shared";
import { cn } from "cn";
import { usePrivacidade } from "@/components/preferencias/preferencias";
import { ArrowDownRightIcon, ArrowLeftRightIcon, ArrowUpRightIcon } from "lucide-react";

const ESTILO: Record<TipoTransacao, { sinal: string; classe: string; Icone: typeof ArrowUpRightIcon; rotulo: string }> = {
  receita: { sinal: "+", classe: "text-receita", Icone: ArrowUpRightIcon, rotulo: "Receita" },
  gasto: { sinal: "−", classe: "text-gasto", Icone: ArrowDownRightIcon, rotulo: "Gasto" },
  transferencia: { sinal: "", classe: "text-muted-foreground", Icone: ArrowLeftRightIcon, rotulo: "Transferência" },
};

/** Valor de lançamento: sinal, ícone e rótulo acessível, não só a cor. */
export function ValorLancamento({ centavos, tipo, className }: { centavos: number; tipo: TipoTransacao; className?: string }) {
  const { sinal, classe, Icone, rotulo } = ESTILO[tipo];
  const oculto = usePrivacidade();
  return (
    <span className={cn("valor inline-flex max-w-full items-center justify-end gap-1 font-medium whitespace-normal wrap-anywhere", classe, className)}>
      <Icone className="size-3.5 shrink-0" aria-hidden="true" />
      <span className="sr-only">{rotulo}: </span>
      {oculto
        ? <><span aria-hidden="true">R$ ••••••</span><span className="sr-only">Valor oculto</span></>
        : <>{sinal}{formatarCentavos(centavos)}</>}
    </span>
  );
}

export function Dinheiro({ centavos, className, moeda = "BRL" }: { centavos: number; className?: string; moeda?: string }) {
  const oculto = usePrivacidade();
  const texto = oculto ? "R$ ••••••" : moeda === "BRL" ? formatarCentavos(centavos) : new Intl.NumberFormat("pt-BR", { style: "currency", currency: moeda }).format(centavos / 100);
  return (
    <span className={cn("valor inline-block max-w-full whitespace-normal wrap-anywhere", className)}>
      <span aria-hidden={oculto}>{texto}</span>
      {oculto && <span className="sr-only">Valor oculto</span>}
    </span>
  );
}
