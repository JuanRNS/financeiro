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
import { Totais } from "./totais";

export function Painel() {
  const [mes, mudarMes] = useMesDaUrl();
  const consulta = useQuery({ queryKey: chaves.painel(mes), queryFn: () => api.obter<PainelMes>(`dashboard?mes=${mes}`) });

  return (
    <>
      <Cabecalho titulo="Painel do mês" descricao="Totais por competência, sem cancelados e sem transferências.">
        <SeletorMes mes={mes} aoMudar={mudarMes} />
      </Cabecalho>
      <Consulta consulta={consulta}>
        {(painel) => (
          <>
            <Totais painel={painel} />
            <div className="grid gap-6 lg:grid-cols-5">
              <GastosPorCategoria itens={painel.gastosPorCategoria} className="lg:col-span-3" />
              <FaturasAbertas faturas={painel.faturasAbertas} className="lg:col-span-2" />
            </div>
          </>
        )}
      </Consulta>
    </>
  );
}
