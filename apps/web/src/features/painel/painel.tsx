"use client";

import type { PainelMes } from "@financeiro/shared";
import { useQuery } from "@tanstack/react-query";
import { Cabecalho } from "@/components/cabecalho";
import { Consulta } from "@/components/estados";
import { SeletorMes, useMesDaUrl } from "@/components/seletor-mes";
import { api } from "@/lib/api";
import { chaves } from "@/lib/consultas";
import { FaturasAbertas } from "./faturas-abertas";
import { GastosPorCategoria } from "./gastos-por-categoria";
import { FluxoDoMes } from "./fluxo-do-mes";
import { Totais } from "./totais";

export function Painel() {
  const [mes, mudarMes] = useMesDaUrl();
  const consulta = useQuery({ queryKey: chaves.painel(mes), queryFn: () => api.obter<PainelMes>(`dashboard?mes=${mes}`) });

  return (
    <>
      <Cabecalho titulo="Painel do mês" descricao="Receitas, gastos e compromissos por mês de competência.">
        <SeletorMes mes={mes} aoMudar={mudarMes} />
      </Cabecalho>
      <Consulta consulta={consulta}>
        {(painel) => (
          <div key={painel.mes} className="grid min-w-0 gap-6 motion-safe:animate-in motion-safe:fade-in motion-safe:duration-500">
            <Totais painel={painel} />
            <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
              <FluxoDoMes painel={painel} />
              <GastosPorCategoria itens={painel.gastosPorCategoria} />
            </div>
            <FaturasAbertas faturas={painel.faturasAbertas} />
          </div>
        )}
      </Consulta>
    </>
  );
}
