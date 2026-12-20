"use client";

import { useQuery } from "@tanstack/react-query";
import { PlusIcon } from "lucide-react";
import { useState } from "react";
import { Cabecalho } from "@/components/cabecalho";
import { Confirmar } from "@/components/confirmar";
import { AlertaErro, Carregando, Vazio } from "@/components/estados";
import { Status } from "@/components/status";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ValorLancamento } from "@/components/valor";
import { api } from "@/lib/api";
import { chaves, nomeDe, useAcao, useCategorias, useContas } from "@/lib/consultas";
import { formatarData } from "@/lib/formatos";
import type { Recorrencia } from "@/lib/tipos";
import { FormularioRecorrencia } from "./formulario-recorrencia";

function Acoes({ recorrencia, aoEditar }: { recorrencia: Recorrencia; aoEditar: () => void }) {
  const cancelar = useAcao(() => api.criar(`recurrences/${recorrencia.id}/cancel`));
  if (recorrencia.status === "cancelada") return null;
  return (
    <div className="flex justify-end gap-1">
      <Button variant="ghost" size="sm" onClick={aoEditar}>
        Editar
      </Button>
      <Confirmar
        gatilho={
          <Button variant="ghost" size="sm" className="text-destructive">
            Cancelar
          </Button>
        }
        titulo="Cancelar recorrência?"
        descricao={`As ocorrências futuras previstas de "${recorrencia.descricao}" são canceladas. As já confirmadas continuam.`}
        rotuloConfirmar="Cancelar recorrência"
        aoConfirmar={() => cancelar.mutateAsync(undefined)}
      />
    </div>
  );
}

export function Recorrencias() {
  const [formulario, setFormulario] = useState<{ alvo: Recorrencia | null } | null>(null);
  const contas = useContas();
  const categorias = useCategorias();
  const consulta = useQuery({ queryKey: chaves.recorrencias, queryFn: () => api.obter<Recorrencia[]>("recurrences") });

  return (
    <>
      <Cabecalho titulo="Recorrências" descricao="As ocorrências previstas são geradas automaticamente.">
        <Button onClick={() => setFormulario({ alvo: null })} disabled={!contas.data || !categorias.data}>
          <PlusIcon aria-hidden="true" />
          Nova recorrência
        </Button>
      </Cabecalho>
      <AlertaErro erro={consulta.error ?? contas.error ?? categorias.error} />
      {!consulta.data || !contas.data || !categorias.data ? (
        !consulta.error && <Carregando />
      ) : consulta.data.length === 0 ? (
        <Vazio>Nenhuma recorrência cadastrada.</Vazio>
      ) : (
        <Card className="py-0">
          <CardContent className="px-0">
              <Table responsivo aria-label="Recorrências cadastradas">
              <TableHeader>
                <TableRow>
                  <TableHead>Descrição</TableHead>
                  <TableHead className="hidden md:table-cell">Conta</TableHead>
                  <TableHead className="text-right">Dia</TableHead>
                  <TableHead className="hidden sm:table-cell">Vigência</TableHead>
                  <TableHead className="text-right">Valor</TableHead>
                  <TableHead className="text-right"><span className="sr-only">Ações</span></TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {consulta.data.map((recorrencia) => (
                  <TableRow key={recorrencia.id} className={recorrencia.status === "cancelada" ? "text-muted-foreground" : undefined}>
                    <TableCell data-label="Descrição" className="whitespace-normal">
                      <span className="flex flex-wrap items-center gap-2 font-medium">
                        {recorrencia.descricao}
                        {recorrencia.status === "cancelada" && <Status status="cancelada" />}
                      </span>
                      <span className="text-xs text-muted-foreground">
                        {nomeDe(categorias.data, recorrencia.categoryId)}
                        {recorrencia.intervaloMeses === 2 && " · A cada dois meses"}
                      </span>
                    </TableCell>
                    <TableCell data-label="Conta">{nomeDe(contas.data, recorrencia.accountId)}</TableCell>
                    <TableCell data-label="Dia" className="valor">{recorrencia.diaDoMes}</TableCell>
                    <TableCell data-label="Vigência" className="text-left">
                      {formatarData(recorrencia.inicio)} – {recorrencia.fim ? formatarData(recorrencia.fim) : "sem fim"}
                    </TableCell>
                    <TableCell data-label="Valor" className="text-right">
                      <ValorLancamento centavos={recorrencia.valorCentavos} tipo={recorrencia.tipo} />
                    </TableCell>
                    <TableCell data-label="Ações">
                      <Acoes recorrencia={recorrencia} aoEditar={() => setFormulario({ alvo: recorrencia })} />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}
      {formulario && contas.data && categorias.data && (
        <FormularioRecorrencia
          key={formulario.alvo?.id ?? "nova"}
          alvo={formulario.alvo}
          contas={contas.data}
          categorias={categorias.data}
          aoFechar={() => setFormulario(null)}
        />
      )}
    </>
  );
}
