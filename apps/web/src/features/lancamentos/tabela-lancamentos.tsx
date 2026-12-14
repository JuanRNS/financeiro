"use client";

import { cn } from "cn";
import Link from "next/link";
import { Confirmar } from "@/components/confirmar";
import { Status } from "@/components/status";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ValorLancamento } from "@/components/valor";
import { api } from "@/lib/api";
import { nomeDe, useAcao } from "@/lib/consultas";
import { formatarData } from "@/lib/formatos";
import type { Categoria, Conta, Fatura, Lancamento } from "@/lib/tipos";

interface Props {
  lancamentos: Lancamento[];
  contas: Conta[];
  categorias: Categoria[];
  faturas: Fatura[];
  aoEditar: (lancamento: Lancamento) => void;
}

function nomeDaConta(lancamento: Lancamento, contas: Conta[]): string {
  const origem = nomeDe(contas, lancamento.accountId);
  return lancamento.contaDestinoId ? `${origem} → ${nomeDe(contas, lancamento.contaDestinoId)}` : origem;
}

function Acoes({ lancamento, fatura, aoEditar }: { lancamento: Lancamento; fatura: Fatura | undefined; aoEditar: (l: Lancamento) => void }) {
  const cancelar = useAcao((id: string) => api.cancelar(`transactions/${id}`));
  if (lancamento.status === "cancelada") return null;
  // Linhas de parcelamento e recorrência só mudam pelas telas próprias (a API responde 409).
  if (lancamento.installmentPurchaseId) {
    return (
      <Button variant="link" size="sm" asChild>
        <Link href="/parcelamentos">Ver parcelamento</Link>
      </Button>
    );
  }
  if (lancamento.recurrenceId) {
    return (
      <Button variant="link" size="sm" asChild>
        <Link href="/recorrencias">Ver recorrência</Link>
      </Button>
    );
  }
  // Fatura fechada ou paga não aceita mudanças nos itens.
  if (fatura && fatura.status !== "aberta") {
    return (
      <Button variant="link" size="sm" className="text-muted-foreground" asChild>
        <Link href={`/faturas/${fatura.id}`}>{fatura.status === "paga" ? "Fatura paga" : "Fatura fechada"}</Link>
      </Button>
    );
  }
  return (
    <div className="flex justify-end gap-1">
      <Button variant="ghost" size="sm" onClick={() => aoEditar(lancamento)}>
        Editar
      </Button>
      <Confirmar
        gatilho={
          <Button variant="ghost" size="sm" className="text-destructive">
            Cancelar
          </Button>
        }
        titulo="Cancelar lançamento?"
        descricao={`"${lancamento.descricao}" fica marcado como cancelado e deixa de contar nos totais.`}
        rotuloConfirmar="Cancelar lançamento"
        aoConfirmar={() => cancelar.mutateAsync(lancamento.id)}
      />
    </div>
  );
}

export function TabelaLancamentos({ lancamentos, contas, categorias, faturas, aoEditar }: Props) {
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead className="w-28">Data</TableHead>
          <TableHead>Descrição</TableHead>
          <TableHead className="hidden md:table-cell">Categoria</TableHead>
          <TableHead className="hidden md:table-cell">Conta</TableHead>
          <TableHead className="text-right">Valor</TableHead>
          <TableHead className="text-right">
            <span className="sr-only">Ações</span>
          </TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {lancamentos.map((lancamento) => {
          const cancelado = lancamento.status === "cancelada";
          const categoria = nomeDe(categorias, lancamento.categoryId);
          const conta = nomeDaConta(lancamento, contas);
          return (
            <TableRow key={lancamento.id} className={cn(cancelado && "text-muted-foreground")}>
              <TableCell className="valor text-left">{formatarData(lancamento.dataCompra)}</TableCell>
              <TableCell className="whitespace-normal">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className={cn("font-medium", cancelado && "line-through")}>{lancamento.descricao}</span>
                  {lancamento.status !== "confirmada" && <Status status={lancamento.status} />}
                  {lancamento.recurrenceId && <Badge variant="outline">Recorrente</Badge>}
                </div>
                <p className="text-xs text-muted-foreground md:hidden">
                  {lancamento.tipo === "transferencia" ? conta : `${categoria} · ${conta}`}
                </p>
              </TableCell>
              <TableCell className="hidden md:table-cell">{lancamento.tipo === "transferencia" ? "—" : categoria}</TableCell>
              <TableCell className="hidden md:table-cell">{conta}</TableCell>
              <TableCell className="text-right">
                <ValorLancamento centavos={lancamento.valorCentavos} tipo={lancamento.tipo} className={cn(cancelado && "line-through opacity-70")} />
              </TableCell>
              <TableCell className="text-right">
                <Acoes lancamento={lancamento} fatura={faturas.find((f) => f.id === lancamento.invoiceId)} aoEditar={aoEditar} />
              </TableCell>
            </TableRow>
          );
        })}
      </TableBody>
    </Table>
  );
}
