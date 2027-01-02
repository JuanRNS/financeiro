"use client";

import { useQuery } from "@tanstack/react-query";
import { ArrowLeftIcon } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { Cabecalho } from "@/components/cabecalho";
import { AlertaErro, Carregando, Vazio } from "@/components/estados";
import { Status } from "@/components/status";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dinheiro } from "@/components/valor";
import { api } from "@/lib/api";
import { chaves, nomeDe, useCategorias, useContas } from "@/lib/consultas";
import { formatarData, nomeDoMes } from "@/lib/formatos";
import type { Conta, FaturaDetalhe as Detalhe } from "@/lib/tipos";
import { CancelarPagamento } from "./cancelar-pagamento";
import { faturaPagavel } from "./ciclo";
import { PagarFatura } from "./pagar-fatura";

function Info({ rotulo, children }: { rotulo: string; children: ReactNode }) {
  return (
    <div className="grid gap-0.5">
      <dt className="text-xs text-muted-foreground">{rotulo}</dt>
      <dd className="font-medium">{children}</dd>
    </div>
  );
}

function Pagamento({ fatura, contas }: { fatura: Detalhe; contas: Conta[] }) {
  const pagamentos = fatura.pagamentos ?? [];
  const temManual = pagamentos.some((p) => p.origem !== "pluggy");
  if (fatura.status === "paga" && !pagamentos.some((p) => p.status === "prevista")) {
    return temManual ? <CancelarPagamento fatura={fatura} /> : null;
  }
  const cartao = contas.find((c) => c.id === fatura.accountId)?.cartao;
  if (cartao && !faturaPagavel(fatura, cartao)) {
    return <Vazio>Fatura de ciclo futuro: o pagamento fica disponível quando ela for a fatura do ciclo atual.</Vazio>;
  }
  if (fatura.totalCentavos <= 0) return <Vazio>Fatura sem valor a pagar.</Vazio>;
  return (
    <>
      <PagarFatura fatura={fatura} contas={contas} />
      {pagamentos.length > 0 && (
        <Card>
          <CardHeader><CardTitle>Pagamentos registrados</CardTitle></CardHeader>
          <CardContent>
            <ul className="grid gap-2">
              {pagamentos.map((p) => (
                <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 text-sm">
                  <span>{formatarData(p.dataCompra)} · {p.status === "prevista" ? "Agendado" : "Confirmado"}</span>
                  <Dinheiro centavos={p.valorCentavos} />
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      )}
      {temManual && <CancelarPagamento fatura={fatura} />}
    </>
  );
}

export function FaturaDetalhe({ id }: { id: string }) {
  const contas = useContas();
  const categorias = useCategorias();
  const consulta = useQuery({ queryKey: chaves.fatura(id), queryFn: () => api.obter<Detalhe>(`invoices/${id}`) });
  const fatura = consulta.data;

  return (
    <>
      <div>
        <Button variant="ghost" size="sm" asChild>
          <Link href="/faturas">
            <ArrowLeftIcon aria-hidden="true" />
            Faturas
          </Link>
        </Button>
      </div>
      <AlertaErro erro={consulta.error ?? contas.error ?? categorias.error} />
      {!fatura || !contas.data || !categorias.data ? (
        !consulta.error && <Carregando />
      ) : (
        <>
          <Cabecalho titulo={`${nomeDe(contas.data, fatura.accountId)} · ${nomeDoMes(fatura.mesReferencia)}`}>
            <Status status={fatura.status} />
          </Cabecalho>
          <Card>
            <CardContent>
              <dl className="grid grid-cols-2 gap-4 sm:grid-cols-4">
                <Info rotulo="Fechamento">{formatarData(fatura.dataFechamento)}</Info>
                <Info rotulo="Vencimento">{formatarData(fatura.dataVencimento)}</Info>
                <Info rotulo="Itens">{fatura.itens.length}</Info>
                <Info rotulo="Total">
                  <Dinheiro centavos={fatura.totalCentavos} className="text-lg" />
                </Info>
              </dl>
            </CardContent>
          </Card>
          <Pagamento fatura={fatura} contas={contas.data} />
          <Card className="pb-0">
            <CardHeader>
              <CardTitle>Itens</CardTitle>
            </CardHeader>
            <CardContent className="px-0">
              {fatura.itens.length === 0 ? (
                <div className="px-4 pb-4"><Vazio>Fatura sem itens.</Vazio></div>
              ) : (
                <Table responsivo aria-label="Itens da fatura">
                  <TableHeader>
                    <TableRow>
                      <TableHead className="w-28">Data</TableHead>
                      <TableHead>Descrição</TableHead>
                      <TableHead>Categoria</TableHead>
                      <TableHead className="text-right">Valor</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {fatura.itens.map((item) => (
                      <TableRow key={item.id}>
                        <TableCell data-label="Data" className="valor text-left">{formatarData(item.dataCompra)}</TableCell>
                        <TableCell data-label="Descrição" className="whitespace-normal">
                          <span className="font-medium">{item.descricao}</span>{" "}
                          {item.status === "prevista" && <Status status="prevista" />}
                        </TableCell>
                        <TableCell data-label="Categoria">{nomeDe(categorias.data, item.categoryId)}</TableCell>
                        <TableCell data-label="Valor" className="text-right"><Dinheiro centavos={item.valorCentavos} /></TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                  <TableFooter>
                    <TableRow>
                      <TableCell colSpan={3} className="font-medium">Total</TableCell>
                      <TableCell className="text-right"><Dinheiro centavos={fatura.totalCentavos} className="font-semibold" /></TableCell>
                    </TableRow>
                  </TableFooter>
                </Table>
              )}
            </CardContent>
          </Card>
        </>
      )}
    </>
  );
}
