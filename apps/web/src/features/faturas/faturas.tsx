"use client";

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
import { nomeDe, useContas, useFaturas } from "@/lib/consultas";
import { formatarData, nomeDoMes } from "@/lib/formatos";

export function Faturas() {
  const [cartaoId, setCartaoId] = useState("");
  const contas = useContas();
  const consulta = useFaturas();

  const cartoes = (contas.data ?? []).filter((c) => c.tipo === "cartao");
  const faturas = (consulta.data ?? []).filter((f) => cartaoId === "" || f.accountId === cartaoId);

  return (
    <>
      <Cabecalho titulo="Faturas">
        <CampoSelecao
          id="filtro-cartao"
          rotulo="Cartão"
          value={cartaoId}
          onChange={(e) => setCartaoId(e.target.value)}
          vazio="Todos os cartões"
          opcoes={cartoes.map((c) => ({ valor: c.id, rotulo: c.nome }))}
        />
      </Cabecalho>
      <AlertaErro erro={consulta.error ?? contas.error} />
      {!consulta.data || !contas.data ? (
        !consulta.error && <Carregando />
      ) : faturas.length === 0 ? (
        <Vazio>Nenhuma fatura ainda. Elas surgem com o primeiro gasto no cartão.</Vazio>
      ) : (
        <Card className="py-0">
          <CardContent className="px-0">
            <Table responsivo aria-label="Faturas dos cartões">
              <TableHeader>
                <TableRow>
                  <TableHead>Fatura</TableHead>
                  <TableHead>Fechamento</TableHead>
                  <TableHead>Vencimento</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Total</TableHead>
                  <TableHead className="text-right"><span className="sr-only">Ações</span></TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {faturas.map((fatura) => (
                  <TableRow key={fatura.id}>
                    <TableCell data-label="Fatura">
                      <div className="min-w-0 text-right wrap-anywhere md:text-left">
                        <span className="font-medium">{nomeDe(contas.data, fatura.accountId)}</span>
                        <span className="block text-xs text-muted-foreground">{nomeDoMes(fatura.mesReferencia)}</span>
                      </div>
                    </TableCell>
                    <TableCell data-label="Fechamento" className="valor text-left">{formatarData(fatura.dataFechamento)}</TableCell>
                    <TableCell data-label="Vencimento" className="valor text-left">{formatarData(fatura.dataVencimento)}</TableCell>
                    <TableCell data-label="Status"><Status status={fatura.status} /></TableCell>
                    <TableCell data-label="Total" className="text-right"><Dinheiro centavos={fatura.totalCentavos} className="font-medium" /></TableCell>
                    <TableCell data-label="Ações" className="text-right">
                      <Button variant="ghost" size="sm" asChild>
                        <Link href={`/faturas/${fatura.id}`}>{fatura.status === "paga" ? "Ver" : "Ver e pagar"}</Link>
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}
    </>
  );
}
