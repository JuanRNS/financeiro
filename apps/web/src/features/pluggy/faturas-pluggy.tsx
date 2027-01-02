"use client";

import type { ConsultaFaturasPluggy } from "@financeiro/shared";
import { ChevronDownIcon, RefreshCwIcon } from "lucide-react";
import { Cabecalho } from "@/components/cabecalho";
import { AlertaErro, Consulta, Vazio } from "@/components/estados";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dinheiro } from "@/components/valor";
import { api } from "@/lib/api";
import { useAcao, useFaturasPluggy } from "@/lib/consultas";
import { formatarData } from "@/lib/formatos";
import { SituacaoFaturaBanco } from "@/features/faturas/situacao-fatura-banco";

const DATA_HORA = new Intl.DateTimeFormat("pt-BR", {
  dateStyle: "short", timeStyle: "short", timeZone: "America/Fortaleza",
});

export function FaturasPluggy() {
  const consulta = useFaturasPluggy();
  const atualizar = useAcao(() => api.criar<ConsultaFaturasPluggy>("pluggy/faturas/consultar"));
  return (
    <>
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
              <Card key={id} className="gap-0 overflow-hidden py-0">
                <details className="group">
                  <summary className="flex min-h-16 cursor-pointer list-none items-center gap-3 px-5 py-4 outline-none focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
                    <ChevronDownIcon className="size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180" aria-hidden="true" />
                    <span className="min-w-0 flex-1 truncate font-medium">{nome}</span>
                    <span className="text-sm text-muted-foreground">{faturas.length} {faturas.length === 1 ? "fatura" : "faturas"}</span>
                  </summary>
                  <div className="border-t">
                <CardHeader>
                  <CardTitle className="sr-only">{nome}</CardTitle>
                  <p className="text-sm text-muted-foreground">
                    {consultadoEm ? `Consultado em ${DATA_HORA.format(new Date(consultadoEm))}` : "Aguardando a primeira consulta"}
                  </p>
                </CardHeader>
                <CardContent className="px-0">
                  {faturas.length === 0 ? (
                    <div className="px-4 pb-4"><Vazio>Nenhuma fatura fechada retornada pelo banco.</Vazio></div>
                  ) : (
                    <Table responsivo aria-label={`Faturas importadas de ${nome}`}>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Vencimento</TableHead>
                          <TableHead>Fechamento</TableHead>
                          <TableHead>Situação</TableHead>
                          <TableHead className="text-right">Total informado pelo banco</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {faturas.map((fatura) => (
                          <TableRow key={fatura.id}>
                          <TableCell data-label="Vencimento">{formatarData(fatura.vencimento)}</TableCell>
                          <TableCell data-label="Fechamento">{fatura.fechamento ? formatarData(fatura.fechamento) : "—"}</TableCell>
                          <TableCell data-label="Situação"><SituacaoFaturaBanco situacao={fatura.situacaoPagamento} fonte={fatura.fontePagamento} /></TableCell>
                          <TableCell data-label="Total informado pelo banco" className="text-right"><Dinheiro centavos={fatura.totalCentavos} /></TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  )}
                </CardContent>
                  </div>
                </details>
              </Card>
            ))}
          </div>
        )}
      </Consulta>
    </>
  );
}
