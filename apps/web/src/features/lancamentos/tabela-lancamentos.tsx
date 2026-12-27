"use client";

import { cn } from "cn";
import { ArrowDownIcon, ArrowDownUpIcon, ArrowUpIcon, ChevronLeftIcon, ChevronRightIcon } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { AcoesRegistro } from "@/components/acoes-registro";
import { Confirmar } from "@/components/confirmar";
import { Status } from "@/components/status";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { NativeSelect } from "@/components/ui/native-select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ValorLancamento } from "@/components/valor";
import { LiquidarOcorrencia } from "@/features/receitas/liquidar-ocorrencia";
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
  if (lancamento.status === "cancelada") return <span className="text-xs text-muted-foreground">Cancelado</span>;
  if (lancamento.installmentPurchaseId) return <Button variant="link" size="sm" asChild><Link href="/parcelamentos">Ver parcelamento</Link></Button>;
  if (lancamento.recurrenceId) return <Button variant="link" size="sm" asChild><Link href="/recorrencias">Ver recorrência</Link></Button>;
  if (fatura && fatura.status !== "aberta") return <Button variant="link" size="sm" className="text-muted-foreground" asChild><Link href={`/faturas/${fatura.id}`}>{fatura.status === "paga" ? "Fatura paga" : "Fatura fechada"}</Link></Button>;

  return (
    <AcoesRegistro nome={lancamento.descricao}>
      {(fechar) => <>
        <Button variant="outline" onClick={() => fechar(() => aoEditar(lancamento))}>Editar lançamento</Button>
        <Confirmar
          gatilho={<Button variant="destructive">Cancelar lançamento</Button>}
          titulo="Cancelar lançamento?"
          descricao={`"${lancamento.descricao}" fica marcado como cancelado e deixa de contar nos totais.`}
          rotuloConfirmar="Cancelar lançamento"
          aoConfirmar={async () => { await cancelar.mutateAsync(lancamento.id); fechar(); }}
        />
      </>}
    </AcoesRegistro>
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
  const inicio = linhas.length ? (atual - 1) * porPagina : 0;
  const fim = Math.min(inicio + porPagina, linhas.length);

  function ordenar(coluna: Coluna) {
    setOrdem((anterior) => ({ coluna, crescente: coluna === anterior.coluna ? !anterior.crescente : true }));
    setPagina(1);
  }

  return (
    <>
      <div className="grid gap-3 border-b px-4 py-3 sm:grid-cols-[1fr_1fr] md:hidden">
        <div className="grid gap-1 text-sm">
          <label htmlFor="movimentos-coluna">Ordenar por</label>
          <NativeSelect id="movimentos-coluna" className="w-full" value={ordem.coluna} onChange={(evento) => {
            const coluna = COLUNAS.find(({ id }) => id === evento.target.value)?.id;
            if (coluna) ordenar(coluna);
          }}>
            {COLUNAS.map(({ id, rotulo }) => <option key={id} value={id}>{rotulo}</option>)}
          </NativeSelect>
        </div>
        <div className="grid gap-1 text-sm">
          <label htmlFor="movimentos-ordem">Ordem</label>
          <NativeSelect id="movimentos-ordem" className="w-full" value={ordem.crescente ? "crescente" : "decrescente"} onChange={(evento) => {
            setOrdem({ ...ordem, crescente: evento.target.value === "crescente" });
            setPagina(1);
          }}>
            <option value="crescente">Crescente</option>
            <option value="decrescente">Decrescente</option>
          </NativeSelect>
        </div>
      </div>
      <Table responsivo aria-label="Lançamentos financeiros">
        <TableHeader>
          <TableRow>
            {COLUNAS.map(({ id, rotulo, classe }) => {
              const ativa = ordem.coluna === id;
              const Icone = ativa ? ordem.crescente ? ArrowUpIcon : ArrowDownIcon : ArrowDownUpIcon;
              return (
                <TableHead key={id} scope="col" className={classe} aria-sort={ativa ? ordem.crescente ? "ascending" : "descending" : undefined}>
                  <Button variant="ghost" size="sm" onClick={() => ordenar(id)} className={cn("-mx-1.5 hidden px-1.5 md:inline-flex", ativa && "text-primary-emphasis")}>
                    {rotulo}<Icone className={cn(!ativa && "text-muted-foreground")} aria-hidden="true" />
                  </Button>
                  <span className="md:hidden">{rotulo}</span>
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
                <TableCell data-label="Data" className="valor text-left">{formatarData(lancamento.dataCompra)}</TableCell>
                <TableCell data-label="Descrição" className="whitespace-normal">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className={cn("font-medium wrap-anywhere", cancelado && "line-through")}>{lancamento.descricao}</span>
                    {lancamento.status !== "confirmada" && <Status status={lancamento.status} />}
                    {lancamento.recurrenceId && <Badge variant="outline">Recorrente</Badge>}
                    {lancamento.installmentPurchaseId && <Badge variant="outline">Parcelado</Badge>}
                    {lancamento.origem !== "web" && <Badge variant="outline">{lancamento.origem === "pluggy" ? "Pluggy" : "Bot"}</Badge>}
                  </div>
                </TableCell>
                <TableCell data-label="Categoria">{categoria}</TableCell>
                <TableCell data-label="Conta">{conta}</TableCell>
                <TableCell data-label="Valor" className="text-right">
                  <ValorLancamento centavos={lancamento.valorCentavos} tipo={lancamento.tipo} className={cn(cancelado && "line-through opacity-70")} />
                </TableCell>
                <TableCell data-label="Ações" className="text-right">
                  <div className="flex flex-wrap items-center justify-end gap-2">
                    {lancamento.tipo !== "transferencia" && !lancamento.invoiceId && lancamento.origem !== "pluggy" &&
                      (lancamento.status === "prevista" || (lancamento.status === "confirmada" && lancamento.realizadoEm === null)) && (
                      <LiquidarOcorrencia id={lancamento.id} tipo={lancamento.tipo}
                        {...(lancamento.status === "confirmada" && { rotulo: "Revisar liquidação" })} />
                    )}
                    <Acoes lancamento={lancamento} fatura={faturas.find((f) => f.id === lancamento.invoiceId)} aoEditar={aoEditar} />
                  </div>
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
      <div className="flex flex-wrap items-center justify-between gap-3 border-t px-4 py-3 text-sm">
        <p className="text-muted-foreground" role="status">
          {linhas.length ? `${inicio + 1}–${fim}` : "0"} de {linhas.length} lançamentos
        </p>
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
            <span className="tabular-nums">{atual} / {totalPaginas || 0}</span>
            <Button variant="outline" size="icon-sm" aria-label="Próxima página" disabled={atual >= totalPaginas} onClick={() => setPagina(atual + 1)}>
              <ChevronRightIcon aria-hidden="true" />
            </Button>
          </nav>
        </div>
      </div>
    </>
  );
}
