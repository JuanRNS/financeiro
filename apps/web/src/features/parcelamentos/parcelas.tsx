"use client";

import { anteciparSchema } from "@financeiro/shared";
import { useState } from "react";
import { Confirmar } from "@/components/confirmar";
import { Status } from "@/components/status";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dinheiro } from "@/components/valor";
import { api } from "@/lib/api";
import { useAcao } from "@/lib/consultas";
import { nomeDoMes } from "@/lib/formatos";
import type { Parcelamento } from "@/lib/tipos";

/** Parcelas do parcelamento; as previstas podem ser antecipadas para a fatura aberta. */
export function Parcelas({ parcelamento }: { parcelamento: Parcelamento }) {
  const [selecionadas, setSelecionadas] = useState<Set<string>>(new Set());
  const antecipar = useAcao(
    (parcelaIds: string[]) => {
      const resultado = anteciparSchema.safeParse({ parcelaIds });
      if (!resultado.success) return Promise.reject(new Error(resultado.error.issues[0]?.message ?? "selecione ao menos uma parcela"));
      return api.criar(`installments/${parcelamento.id}/anticipate`, resultado.data);
    },
    () => setSelecionadas(new Set()),
  );
  const podeAntecipar = parcelamento.status === "ativa";
  const soma = parcelamento.parcelas.filter((p) => selecionadas.has(p.id)).reduce((total, p) => total + p.valorCentavos, 0);

  function alternar(id: string, marcada: boolean) {
    setSelecionadas((atual) => {
      const proxima = new Set(atual);
      if (marcada) proxima.add(id);
      else proxima.delete(id);
      return proxima;
    });
  }

  return (
    <div className="grid gap-3">
      <Table responsivo aria-label={`Parcelas de ${parcelamento.descricao}`}>
        <TableHeader>
          <TableRow>
            {podeAntecipar && <TableHead className="w-10"><span className="sr-only">Selecionar</span></TableHead>}
            <TableHead>Parcela</TableHead>
            <TableHead>Fatura</TableHead>
            <TableHead>Status</TableHead>
            <TableHead className="text-right">Valor</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {parcelamento.parcelas.map((parcela) => {
            const rotulo = `Parcela ${parcela.numero} de ${parcelamento.qtdParcelas}`;
            return (
              <TableRow key={parcela.id} data-state={selecionadas.has(parcela.id) ? "selected" : undefined}>
                {podeAntecipar && (
                  <TableCell data-label="Antecipar">
                    {parcela.status === "prevista" && (
                      <Checkbox
                        checked={selecionadas.has(parcela.id)}
                        onCheckedChange={(v) => alternar(parcela.id, v === true)}
                        aria-label={`Selecionar ${rotulo.toLowerCase()}`}
                      />
                    )}
                  </TableCell>
                )}
                <TableCell data-label="Parcela" className="valor text-left">
                  {parcela.numero}/{parcelamento.qtdParcelas}
                </TableCell>
                <TableCell data-label="Fatura">{nomeDoMes(parcela.mesCompetencia)}</TableCell>
                <TableCell data-label="Status"><Status status={parcela.status} /></TableCell>
                <TableCell data-label="Valor" className="text-right"><Dinheiro centavos={parcela.valorCentavos} /></TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
      {podeAntecipar && (
        <div className="flex flex-wrap items-center justify-end gap-3 px-4">
          <span className="text-sm text-muted-foreground" aria-live="polite">
            {selecionadas.size === 0 ? "Selecione parcelas previstas para antecipar." : <>{selecionadas.size} selecionada(s): <Dinheiro centavos={soma} /></>}
          </span>
          <Confirmar
            gatilho={<Button variant="outline" size="sm" disabled={selecionadas.size === 0 || antecipar.isPending}>Antecipar para a fatura atual</Button>}
            titulo="Antecipar parcelas?"
            descricao={<>O valor de <Dinheiro centavos={soma} /> será lançado na fatura aberta do cartão.</>}
            rotuloConfirmar="Antecipar parcelas"
            variante="default"
            aoConfirmar={() => antecipar.mutateAsync([...selecionadas])}
          />
        </div>
      )}
    </div>
  );
}
