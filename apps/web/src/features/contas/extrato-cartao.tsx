"use client";

import type { ExtratoCartao as DadosExtrato } from "@financeiro/shared";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeftIcon, RefreshCwIcon } from "lucide-react";
import Link from "next/link";
import { Cabecalho } from "@/components/cabecalho";
import { Consulta, Vazio } from "@/components/estados";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dinheiro } from "@/components/valor";
import { api } from "@/lib/api";
import { formatarData } from "@/lib/formatos";

function Valor({ centavos, moeda }: { centavos: number; moeda: string }) {
  if (moeda === "BRL") return <Dinheiro centavos={centavos} />;
  return <span className="valor">{new Intl.NumberFormat("pt-BR", { style: "currency", currency: moeda }).format(centavos / 100)}</span>;
}

export function ExtratoCartao({ id }: { id: string }) {
  const consulta = useQuery({
    queryKey: ["extrato-cartao", id],
    queryFn: () => api.obter<DadosExtrato>(`accounts/${encodeURIComponent(id)}/extrato`),
  });

  return (
    <>
      <div>
        <Button variant="ghost" size="sm" asChild>
          <Link href="/contas"><ArrowLeftIcon aria-hidden="true" /> Contas e cartões</Link>
        </Button>
      </div>
      <Cabecalho titulo={consulta.data?.nome ?? "Faturas e gastos"} descricao="Extrato informado pelo banco via Pluggy">
        <Button variant="outline" disabled={consulta.isFetching} onClick={() => void consulta.refetch()}>
          <RefreshCwIcon aria-hidden="true" />
          {consulta.isFetching ? "Consultando…" : "Atualizar"}
        </Button>
      </Cabecalho>
      <Consulta consulta={consulta}>
        {({ faturas, gastos, desde }) => (
          <div className="grid gap-6">
            <Card className="pb-0">
              <CardHeader><CardTitle>Faturas</CardTitle></CardHeader>
              <CardContent className="px-0">
                {faturas.length === 0 ? (
                  <div className="px-4 pb-4"><Vazio>Nenhuma fatura retornada pelo banco.</Vazio></div>
                ) : (
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Vencimento</TableHead>
                        <TableHead>Fechamento</TableHead>
                        <TableHead className="text-right">Total da fatura</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {faturas.map((fatura) => (
                        <TableRow key={fatura.id}>
                          <TableCell>{formatarData(fatura.vencimento)}</TableCell>
                          <TableCell>{fatura.fechamento ? formatarData(fatura.fechamento) : "—"}</TableCell>
                          <TableCell className="text-right"><Valor centavos={fatura.totalCentavos} moeda={fatura.moeda} /></TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                )}
              </CardContent>
            </Card>
            <Card className="pb-0">
              <CardHeader><CardTitle>Gastos desde {formatarData(desde)}</CardTitle></CardHeader>
              <CardContent className="px-0">
                {gastos.length === 0 ? (
                  <div className="px-4 pb-4"><Vazio>Nenhum gasto retornado no período.</Vazio></div>
                ) : (
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Data</TableHead>
                        <TableHead>Descrição</TableHead>
                        <TableHead className="text-right">Valor</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {gastos.map((gasto) => (
                        <TableRow key={gasto.id}>
                          <TableCell>{formatarData(gasto.data)}</TableCell>
                          <TableCell className="whitespace-normal">
                            {gasto.descricao ?? "Gasto no cartão"}{" "}
                            {gasto.pendente && <Badge variant="outline">Pendente</Badge>}
                          </TableCell>
                          <TableCell className="text-right"><Valor centavos={gasto.valorCentavos} moeda={gasto.moeda} /></TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                )}
              </CardContent>
            </Card>
          </div>
        )}
      </Consulta>
    </>
  );
}
