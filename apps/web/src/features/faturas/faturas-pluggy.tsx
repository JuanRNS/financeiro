"use client";

import type { ConsultaFaturasPluggy, FaturasPluggy as DadosFaturas } from "@financeiro/shared";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeftIcon, RefreshCwIcon } from "lucide-react";
import Link from "next/link";
import { Cabecalho } from "@/components/cabecalho";
import { AlertaErro, Consulta, Vazio } from "@/components/estados";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dinheiro } from "@/components/valor";
import { api } from "@/lib/api";
import { useAcao } from "@/lib/consultas";
import { formatarData } from "@/lib/formatos";

const DATA_HORA = new Intl.DateTimeFormat("pt-BR", {
  dateStyle: "short", timeStyle: "short", timeZone: "America/Fortaleza",
});

export function FaturasPluggy() {
  const consulta = useQuery({ queryKey: ["pluggy", "faturas"], queryFn: () => api.obter<DadosFaturas>("pluggy/faturas") });
  const atualizar = useAcao(() => api.criar<ConsultaFaturasPluggy>("pluggy/faturas/consultar"));
  return (
    <>
      <div>
        <Button variant="ghost" size="sm" asChild>
          <Link href="/faturas"><ArrowLeftIcon aria-hidden="true" /> Faturas</Link>
        </Button>
      </div>
      <Cabecalho titulo="Faturas da Pluggy" descricao="Consultas às 08h, 10h, 12h, 14h, 16h e 18h, no horário de Fortaleza.">
        <Button variant="outline" disabled={atualizar.isPending || !consulta.data?.cartoes.length} onClick={() => atualizar.mutate()}>
          <RefreshCwIcon aria-hidden="true" /> {atualizar.isPending ? "Consultando…" : "Consultar agora"}
        </Button>
      </Cabecalho>
      <AlertaErro erro={atualizar.error} />
      {atualizar.data && (
        <p role="status" className="text-sm text-muted-foreground">
          Cartões consultados: {atualizar.data.consultados}. Faturas encontradas: {atualizar.data.faturas}.
          {atualizar.data.falhas > 0 ? ` Falhas na consulta: ${atualizar.data.falhas}.` : null}
        </p>
      )}
      <Consulta consulta={consulta}>
        {({ cartoes }) => cartoes.length === 0 ? <Vazio>Nenhum cartão vinculado à Pluggy.</Vazio> : (
          <div className="grid gap-6">
            {cartoes.map(({ id, nome, consultadoEm, faturas }) => (
              <Card key={id} className="pb-0">
                <CardHeader>
                  <CardTitle>{nome}</CardTitle>
                  <p className="text-sm text-muted-foreground">
                    {consultadoEm ? `Consultado em ${DATA_HORA.format(new Date(consultadoEm))}` : "Aguardando a primeira consulta"}
                  </p>
                </CardHeader>
                <CardContent className="px-0">
                  {faturas.length === 0 ? (
                    <div className="px-4 pb-4"><Vazio>Nenhuma fatura fechada retornada pelo banco.</Vazio></div>
                  ) : (
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Vencimento</TableHead>
                          <TableHead>Fechamento</TableHead>
                          <TableHead className="text-right">Total informado pelo banco</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {faturas.map((fatura) => (
                          <TableRow key={fatura.id}>
                            <TableCell>{formatarData(fatura.vencimento)}</TableCell>
                            <TableCell>{fatura.fechamento ? formatarData(fatura.fechamento) : "—"}</TableCell>
                            <TableCell className="text-right"><Dinheiro centavos={fatura.totalCentavos} /></TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  )}
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </Consulta>
    </>
  );
}
