import type { PainelMes } from "@financeiro/shared";
import { ChevronRightIcon } from "lucide-react";
import Link from "next/link";
import { Vazio } from "@/components/estados";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dinheiro } from "@/components/valor";
import { formatarData, nomeDoMes } from "@/lib/formatos";

export function FaturasAbertas({ faturas, className }: { faturas: PainelMes["faturasAbertas"]; className?: string }) {
  return (
    <Card className={className}>
      <CardHeader>
        <CardTitle>Faturas a pagar</CardTitle>
        <CardDescription>Fechadas ainda não pagas e a aberta do ciclo atual de cada cartão.</CardDescription>
      </CardHeader>
      <CardContent>
        {faturas.length === 0 ? (
          <Vazio>Nenhuma fatura a pagar.</Vazio>
        ) : (
          <ul className="-mx-2 grid gap-1">
            {faturas.map((fatura) => (
              <li key={fatura.invoiceId}>
                <Link
                  href={`/faturas/${fatura.invoiceId}`}
                  className="flex items-center gap-3 rounded-lg px-2 py-2 outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50"
                >
                  <div className="grid flex-1 gap-0.5">
                    <span className="text-sm font-medium">
                      {fatura.conta} · {nomeDoMes(fatura.mesReferencia)}
                    </span>
                    <span className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                      <Badge variant={fatura.status === "fechada" ? "secondary" : "outline"}>
                        {fatura.status === "fechada" ? "Fechada — a pagar" : "Aberta — ciclo atual"}
                      </Badge>
                      Vence em {formatarData(fatura.dataVencimento)}
                    </span>
                  </div>
                  <Dinheiro centavos={fatura.totalCentavos} className="text-sm font-medium" />
                  <ChevronRightIcon className="size-4 text-muted-foreground" aria-hidden="true" />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
