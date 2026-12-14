"use client";

import { hojeSP, somarMeses } from "@financeiro/shared";
import { ChevronLeftIcon, ChevronRightIcon } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCallback } from "react";
import { Button } from "@/components/ui/button";
import { mesDaUrl, nomeDoMes } from "@/lib/formatos";

/** Mês selecionado em `?mes=AAAA-MM`; sem parâmetro vale o mês atual de São Paulo. */
export function useMesDaUrl(): [string, (mes: string) => void] {
  const parametros = useSearchParams();
  const roteador = useRouter();
  const caminho = usePathname();
  const mes = mesDaUrl(parametros.get("mes"), hojeSP());
  const mudar = useCallback(
    (novo: string) => {
      const proximos = new URLSearchParams(parametros);
      proximos.set("mes", novo);
      roteador.replace(`${caminho}?${proximos.toString()}`, { scroll: false });
    },
    [parametros, roteador, caminho],
  );
  return [mes, mudar];
}

export function SeletorMes({ mes, aoMudar }: { mes: string; aoMudar: (mes: string) => void }) {
  return (
    <div className="flex items-center gap-1 rounded-lg border bg-card p-1" role="group" aria-label="Mês">
      <Button variant="ghost" size="icon-sm" onClick={() => aoMudar(somarMeses(mes, -1))} aria-label="Mês anterior">
        <ChevronLeftIcon aria-hidden="true" />
      </Button>
      <span className="min-w-36 text-center text-sm font-medium" aria-live="polite">
        {nomeDoMes(mes)}
      </span>
      <Button variant="ghost" size="icon-sm" onClick={() => aoMudar(somarMeses(mes, 1))} aria-label="Próximo mês">
        <ChevronRightIcon aria-hidden="true" />
      </Button>
    </div>
  );
}
