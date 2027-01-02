"use client";

import type { ConsultaFaturasPluggy } from "@financeiro/shared";
import { RefreshCwIcon } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Cabecalho } from "@/components/cabecalho";
import { CampoSelecao } from "@/components/campos";
import { AlertaErro, Carregando, Vazio } from "@/components/estados";
import { Status } from "@/components/status";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dinheiro } from "@/components/valor";
import { api } from "@/lib/api";
import { nomeDe, useAcao, useContas, useFaturas, useFaturasPluggy } from "@/lib/consultas";
import { formatarData, nomeDoMes } from "@/lib/formatos";
import { faturasDaLista } from "./faturas-da-lista";
import { SituacaoFaturaBanco } from "./situacao-fatura-banco";

export function Faturas() {
  const [cartaoId, setCartaoId] = useState("");
  const contas = useContas();
  const internas = useFaturas();
  const importadas = useFaturasPluggy();
  const atualizar = useAcao(() => api.criar<ConsultaFaturasPluggy>("pluggy/faturas/consultar"));

  const cartoes = (contas.data ?? []).filter((c) => c.tipo === "cartao");
  const cartoesImportados = importadas.data?.cartoes ?? [];
  const faturas = faturasDaLista(internas.data ?? [], cartoesImportados)
    .filter((fatura) => !cartaoId || fatura.contaId === cartaoId);
  const carregando = contas.isPending || internas.isPending || importadas.isPending;
  const erro = contas.error ?? internas.error ?? importadas.error;

  return (
    <>
      <Cabecalho titulo="Faturas">
        <div className="grid w-full gap-2 sm:w-auto sm:grid-cols-[minmax(0,13rem)_auto] sm:items-end">
          <CampoSelecao
            id="filtro-cartao"
            rotulo="Cartão"
            value={cartaoId}
            onChange={(e) => setCartaoId(e.target.value)}
            vazio="Todos os cartões"
            opcoes={cartoes.map((c) => ({ valor: c.id, rotulo: c.nome }))}
          />
          {cartoesImportados.length > 0 && (
            <Button className="w-full sm:w-auto" variant="outline" disabled={atualizar.isPending} onClick={() => atualizar.mutate()}>
              <RefreshCwIcon aria-hidden="true" /> {atualizar.isPending ? "Consultando…" : "Consultar faturas na Pluggy"}
            </Button>
          )}
        </div>
      </Cabecalho>
      <AlertaErro erro={erro ?? atualizar.error} />
      {atualizar.data && (
        <p role="status" className="text-sm text-muted-foreground">
          Faturas retornadas pela Pluggy: {atualizar.data.faturas}.
          {atualizar.data.falhas > 0 && ` Cartões com falha na consulta: ${atualizar.data.falhas}.`}
        </p>
      )}
      {faturas.length === 0 ? (
        carregando ? <Carregando /> : !erro && <Vazio>Nenhuma fatura registrada para esta seleção.</Vazio>
      ) : (
        <Card className="py-0">
          <CardContent className="px-0">
            <Table responsivo aria-label="Faturas dos cartões">
              <TableHeader>
                <TableRow>
                  <TableHead>Fatura</TableHead>
                  <TableHead>Fechamento</TableHead>
                  <TableHead>Vencimento</TableHead>
                  <TableHead>Situação</TableHead>
                  <TableHead className="text-right">Total</TableHead>
                  <TableHead className="text-right"><span className="sr-only">Ações</span></TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {faturas.map((fatura) => {
                  const { interna, banco } = fatura;
                  return (
                    <TableRow key={fatura.chave}>
                      <TableCell data-label="Fatura">
                        <div className="min-w-0 text-right wrap-anywhere md:text-left">
                          <span className="font-medium">{cartoesImportados.find(({ id }) => id === fatura.contaId)?.nome ?? nomeDe(contas.data, fatura.contaId)}</span>
                          <span className="block text-xs text-muted-foreground">{nomeDoMes(fatura.mesReferencia)}</span>
                        </div>
                      </TableCell>
                      <TableCell data-label="Fechamento" className="valor text-left">{fatura.fechamento ? formatarData(fatura.fechamento) : "Indisponível"}</TableCell>
                      <TableCell data-label="Vencimento" className="valor text-left">{formatarData(fatura.vencimento)}</TableCell>
                      <TableCell data-label="Situação">
                        {banco ? (
                          <div className="grid gap-1">
                            <SituacaoFaturaBanco situacao={banco.situacaoPagamento} fonte={banco.fontePagamento} />
                            {interna && !(interna.status === "paga" && banco.situacaoPagamento === "paga") && (
                              <div className="flex flex-wrap items-center gap-1">
                                <Status status={interna.status} />
                                <span className="text-xs text-muted-foreground">No Financeiro</span>
                              </div>
                            )}
                          </div>
                        ) : interna && <Status status={interna.status} />}
                      </TableCell>
                      <TableCell data-label="Total" className="text-right">
                        <div className="grid justify-items-end gap-1">
                          <Dinheiro centavos={fatura.totalCentavos} className="font-medium" />
                          {banco && <span className="text-xs text-muted-foreground">Informado pelo banco</span>}
                          {interna && banco && interna.totalCentavos !== banco.totalCentavos && (
                            <span className="text-xs text-muted-foreground">No Financeiro <Dinheiro centavos={interna.totalCentavos} /></span>
                          )}
                        </div>
                      </TableCell>
                      <TableCell data-label="Ações" className="text-right">
                        <Button variant="ghost" size="sm" asChild>
                          {interna ? (
                            <Link href={`/faturas/${interna.id}`}>
                              {banco ? "Ver lançamentos" : interna.status === "paga" ? "Ver" : "Ver e pagar"}
                            </Link>
                          ) : (
                            <Link href={`/contas/${fatura.contaId}/extrato`}>Ver extrato</Link>
                          )}
                        </Button>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}
    </>
  );
}
