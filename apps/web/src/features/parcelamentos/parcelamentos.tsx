"use client";

import { useQuery } from "@tanstack/react-query";
import { ChevronDownIcon, PlusIcon } from "lucide-react";
import { useState } from "react";
import { Cabecalho } from "@/components/cabecalho";
import { Confirmar } from "@/components/confirmar";
import { AlertaErro, Carregando, Vazio } from "@/components/estados";
import { Status } from "@/components/status";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Dinheiro } from "@/components/valor";
import { api } from "@/lib/api";
import { chaves, nomeDe, useAcao, useCategorias, useContas } from "@/lib/consultas";
import { formatarData, nomeDoMes } from "@/lib/formatos";
import type { Categoria, Conta, Parcelamento } from "@/lib/tipos";
import { FormularioParcelamento } from "./formulario-parcelamento";
import { Parcelas } from "./parcelas";

function ItemParcelamento({ parcelamento, contas, categorias }: { parcelamento: Parcelamento; contas: Conta[]; categorias: Categoria[] }) {
  const cancelar = useAcao(() => api.criar(`installments/${parcelamento.id}/cancel`));
  const previstas = parcelamento.parcelas.filter((parcela) => parcela.status === "prevista");
  const proxima = [...previstas].sort((a, b) => a.numero - b.numero)[0];

  return (
    <Card className="gap-0 py-0">
      <details className="group">
        <summary className="flex cursor-pointer list-none flex-wrap items-center gap-x-4 gap-y-1 rounded-xl px-4 py-3 outline-none focus-visible:ring-3 focus-visible:ring-ring/50 [&::-webkit-details-marker]:hidden">
          <ChevronDownIcon className="size-4 text-muted-foreground transition-transform group-open:rotate-180" aria-hidden="true" />
          <div className="grid min-w-0 flex-1 gap-0.5">
            <span className="flex flex-wrap items-center gap-2 font-medium">
              <span className="wrap-anywhere">{parcelamento.descricao}</span>
              <Status status={parcelamento.status} />
            </span>
            <span className="text-xs text-muted-foreground">
              {nomeDe(contas, parcelamento.accountId)} · {nomeDe(categorias, parcelamento.categoryId)} · compra em {formatarData(parcelamento.dataCompra)}
              {parcelamento.parcelasPagas > 0 && ` · ${parcelamento.parcelasPagas} paga(s) antes do cadastro`}
            </span>
          </div>
          <div className="grid justify-items-end gap-0.5">
            <Dinheiro centavos={parcelamento.valorTotalCentavos} className="font-medium" />
            <span className="text-right text-xs text-muted-foreground">
              {previstas.length} de {parcelamento.qtdParcelas} parcelas previstas
            </span>
          </div>
        </summary>
        <div className="grid gap-3 border-t px-4 pt-4 pb-4">
          {proxima && (
            <dl className="grid gap-3 rounded-lg bg-muted/60 p-3 text-sm sm:grid-cols-2">
              <div>
                <dt className="text-muted-foreground">Parcela {proxima.numero} de {parcelamento.qtdParcelas}</dt>
                <dd><Dinheiro centavos={proxima.valorCentavos} /> · {nomeDoMes(proxima.mesCompetencia)}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Total das parcelas previstas</dt>
                <dd><Dinheiro centavos={previstas.reduce((soma, parcela) => soma + parcela.valorCentavos, 0)} /></dd>
              </div>
            </dl>
          )}
          <Parcelas parcelamento={parcelamento} />
          {parcelamento.status === "ativa" && (
            <div className="flex justify-end px-4">
              <Confirmar
                gatilho={
                  <Button variant="ghost" size="sm" className="text-destructive">
                    Cancelar parcelamento
                  </Button>
                }
                titulo="Cancelar parcelamento?"
                descricao="As parcelas ainda previstas são canceladas. As já confirmadas continuam nas faturas."
                rotuloConfirmar="Cancelar parcelamento"
                aoConfirmar={() => cancelar.mutateAsync(undefined)}
              />
            </div>
          )}
        </div>
      </details>
    </Card>
  );
}

export function Parcelamentos() {
  const [criando, setCriando] = useState(false);
  const contas = useContas();
  const categorias = useCategorias();
  const consulta = useQuery({ queryKey: chaves.parcelamentos, queryFn: () => api.obter<Parcelamento[]>("installments") });

  return (
    <>
      <Cabecalho titulo="Parcelamentos" descricao="Compras parceladas no cartão. Abra um item para ver, antecipar ou cancelar parcelas.">
        <Button onClick={() => setCriando(true)} disabled={!contas.data || !categorias.data}>
          <PlusIcon aria-hidden="true" />
          Novo parcelamento
        </Button>
      </Cabecalho>
      <AlertaErro erro={consulta.error ?? contas.error ?? categorias.error} />
      {!consulta.data || !contas.data || !categorias.data ? (
        !consulta.error && <Carregando />
      ) : consulta.data.length === 0 ? (
        <Vazio>Nenhum parcelamento cadastrado.</Vazio>
      ) : (
        <div className="grid gap-3">
          {consulta.data.map((parcelamento) => (
            <ItemParcelamento key={parcelamento.id} parcelamento={parcelamento} contas={contas.data} categorias={categorias.data} />
          ))}
        </div>
      )}
      {criando && contas.data && categorias.data && (
        <FormularioParcelamento contas={contas.data} categorias={categorias.data} aoFechar={() => setCriando(false)} />
      )}
    </>
  );
}
