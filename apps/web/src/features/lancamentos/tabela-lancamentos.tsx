"use client";

import { cn } from "cn";
import { ArrowDownIcon, ArrowDownUpIcon, ArrowUpIcon, ChevronLeftIcon, ChevronRightIcon } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Confirmar } from "@/components/confirmar";
import { Status } from "@/components/status";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { NativeSelect } from "@/components/ui/native-select";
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

const COLUNAS = [
  { id: "data", rotulo: "Data", classe: "w-28" },
  { id: "descricao", rotulo: "Descrição", classe: "min-w-40" },
  { id: "categoria", rotulo: "Categoria", classe: "" },
  { id: "conta", rotulo: "Conta", classe: "" },
  { id: "valor", rotulo: "Valor", classe: "text-right" },
] as const;

type Coluna = (typeof COLUNAS)[number]["id"];
const COMPARADOR = new Intl.Collator("pt-BR", { sensitivity: "base", numeric: true });

export function TabelaLancamentos({ lancamentos, contas, categorias, faturas, aoEditar }: Props) {
  const [ordem, setOrdem] = useState<{ coluna: Coluna; crescente: boolean }>({ coluna: "data", crescente: false });
  const [pagina, setPagina] = useState(1);
  const [porPagina, setPorPagina] = useState(25);

  const linhas = lancamentos.map((lancamento) => ({
    lancamento,
    data: lancamento.dataCompra,
    descricao: lancamento.descricao,
    categoria: lancamento.tipo === "transferencia" ? "—" : nomeDe(categorias, lancamento.categoryId),
    conta: nomeDaConta(lancamento, contas),
    valor: lancamento.tipo === "gasto" ? -lancamento.valorCentavos : lancamento.valorCentavos,
  }));
  linhas.sort((a, b) => {
    const { coluna, crescente } = ordem;
    const diferenca = coluna === "valor" ? a.valor - b.valor : COMPARADOR.compare(a[coluna], b[coluna]);
    return crescente ? diferenca : -diferenca;
  });

  const totalPaginas = Math.ceil(linhas.length / porPagina);
  const atual = Math.min(pagina, totalPaginas);
  if (pagina !== atual) setPagina(atual);
  const inicio = (atual - 1) * porPagina;
  const fim = Math.min(inicio + porPagina, linhas.length);

  function ordenar(coluna: Coluna) {
    setOrdem((anterior) => ({ coluna, crescente: coluna === anterior.coluna ? !anterior.crescente : true }));
    setPagina(1);
  }

  return (
    <>
      <Table>
        <TableHeader>
          <TableRow>
            {COLUNAS.map(({ id, rotulo, classe }) => {
              const ativa = ordem.coluna === id;
              const Icone = ativa ? ordem.crescente ? ArrowUpIcon : ArrowDownIcon : ArrowDownUpIcon;
              return (
                <TableHead key={id} scope="col" className={classe} aria-sort={ativa ? ordem.crescente ? "ascending" : "descending" : undefined}>
                  <Button variant="ghost" size="sm" onClick={() => ordenar(id)} className={cn("-mx-1.5 px-1.5", ativa && "text-primary")}>
                    {rotulo}
                    <Icone className={cn(!ativa && "text-muted-foreground")} aria-hidden="true" />
                  </Button>
                </TableHead>
              );
            })}
            <TableHead scope="col" className="text-right"><span className="sr-only">Ações</span></TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {linhas.slice(inicio, fim).map(({ lancamento, categoria, conta }) => {
            const cancelado = lancamento.status === "cancelada";
            return (
              <TableRow key={lancamento.id} className={cn(cancelado && "text-muted-foreground")}>
                <TableCell className="valor text-left">{formatarData(lancamento.dataCompra)}</TableCell>
                <TableCell className="whitespace-normal">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className={cn("font-medium", cancelado && "line-through")}>{lancamento.descricao}</span>
                    {lancamento.status !== "confirmada" && <Status status={lancamento.status} />}
                    {lancamento.recurrenceId && <Badge variant="outline">Recorrente</Badge>}
                  </div>
                </TableCell>
                <TableCell>{categoria}</TableCell>
                <TableCell>{conta}</TableCell>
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
      <div className="flex flex-wrap items-center justify-between gap-3 border-t px-4 py-3 text-sm">
        <p className="text-muted-foreground" role="status">{inicio + 1}–{fim} de {linhas.length} lançamentos</p>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <label className="flex items-center gap-2">
            Por página
            <NativeSelect value={porPagina} onChange={(evento) => { setPorPagina(Number(evento.target.value)); setPagina(1); }}>
              {[10, 25, 50].map((quantidade) => <option key={quantidade} value={quantidade}>{quantidade}</option>)}
            </NativeSelect>
          </label>
          <nav aria-label="Paginação de lançamentos" className="flex items-center gap-2">
            <Button variant="outline" size="icon-sm" aria-label="Página anterior" disabled={atual <= 1} onClick={() => setPagina(atual - 1)}>
              <ChevronLeftIcon aria-hidden="true" />
            </Button>
            <span className="tabular-nums">{atual} / {totalPaginas}</span>
            <Button variant="outline" size="icon-sm" aria-label="Próxima página" disabled={atual >= totalPaginas} onClick={() => setPagina(atual + 1)}>
              <ChevronRightIcon aria-hidden="true" />
            </Button>
          </nav>
        </div>
      </div>
    </>
  );
}
