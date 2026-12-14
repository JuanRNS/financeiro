import { formatarCentavos } from "@financeiro/shared";
import type { TipoTransacao } from "@financeiro/shared";
import { cn } from "cn";
import { ArrowDownRightIcon, ArrowLeftRightIcon, ArrowUpRightIcon } from "lucide-react";

const ESTILO: Record<TipoTransacao, { sinal: string; classe: string; Icone: typeof ArrowUpRightIcon; rotulo: string }> = {
  receita: { sinal: "+", classe: "text-receita", Icone: ArrowUpRightIcon, rotulo: "Receita" },
  gasto: { sinal: "−", classe: "text-gasto", Icone: ArrowDownRightIcon, rotulo: "Gasto" },
  transferencia: { sinal: "", classe: "text-muted-foreground", Icone: ArrowLeftRightIcon, rotulo: "Transferência" },
};

/** Valor de lançamento: sinal, ícone e rótulo acessível, não só a cor. */
export function ValorLancamento({ centavos, tipo, className }: { centavos: number; tipo: TipoTransacao; className?: string }) {
  const { sinal, classe, Icone, rotulo } = ESTILO[tipo];
  return (
    <span className={cn("valor inline-flex items-center justify-end gap-1 font-medium", classe, className)}>
      <Icone className="size-3.5 shrink-0" aria-hidden="true" />
      <span className="sr-only">{rotulo}: </span>
      {sinal}
      {formatarCentavos(centavos)}
    </span>
  );
}

export function Dinheiro({ centavos, className }: { centavos: number; className?: string }) {
  return <span className={cn("valor", className)}>{formatarCentavos(centavos)}</span>;
}
