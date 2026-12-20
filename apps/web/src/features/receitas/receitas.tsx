"use client";

import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { CheckIcon } from "lucide-react";
import { Cabecalho } from "@/components/cabecalho";
import { AlertaErro, Carregando, Vazio } from "@/components/estados";
import { CampoTexto } from "@/components/campos";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ValorLancamento } from "@/components/valor";
import { api } from "@/lib/api";
import { chaves, nomeDe, useAcao, useCategorias, useContas } from "@/lib/consultas";
import { formatarData } from "@/lib/formatos";
import type { Categoria, Conta, Lancamento } from "@/lib/tipos";

function Linha({ receita, contas, categorias }: { receita: Lancamento; contas: Conta[]; categorias: Categoria[] }) {
  const confirmar = useAcao(() => api.criar(`incomes/${receita.id}/confirm`));
  return (
    <TableRow>
      <TableCell data-label="Data" className="valor text-left">{formatarData(receita.dataCompra)}</TableCell>
      <TableCell data-label="Descrição" className="whitespace-normal">
        <span className="flex flex-wrap items-center gap-2 font-medium">
          {receita.descricao}
          {receita.recurrenceId && <Badge variant="outline">Recorrente</Badge>}
        </span>
        <span className="block text-sm text-muted-foreground">
          {nomeDe(categorias, receita.categoryId)} · {nomeDe(contas, receita.accountId)}
        </span>
        {confirmar.error && (
          <span role="alert" className="block text-xs text-destructive">
            {confirmar.error.message}
          </span>
        )}
      </TableCell>
      <TableCell data-label="Valor" className="text-right">
        <ValorLancamento centavos={receita.valorCentavos} tipo="receita" />
      </TableCell>
      <TableCell data-label="Ações" className="text-right">
        <Button variant="outline" size="sm" disabled={confirmar.isPending} onClick={() => confirmar.mutate(undefined)}>
          <CheckIcon aria-hidden="true" />
          {confirmar.isPending ? "Marcando…" : "Marcar recebida"}
        </Button>
      </TableCell>
    </TableRow>
  );
}

export function Receitas() {
  const contas = useContas();
  const categorias = useCategorias();
  const consulta = useQuery({ queryKey: chaves.receitas, queryFn: () => api.obter<Lancamento[]>("incomes?status=prevista") });
  const [busca, setBusca] = useState("");
  const visiveis = (consulta.data ?? []).filter((receita) => receita.descricao.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("pt-BR").includes(busca.trim().normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("pt-BR")));

  return (
    <>
      <Cabecalho titulo="Receitas previstas" descricao="Receitas futuras. Marque como recebida quando o dinheiro entrar na conta." />
      <AlertaErro erro={consulta.error ?? contas.error ?? categorias.error} />
      {consulta.data && consulta.data.length > 0 && <section aria-label="Filtros de receitas" className="max-w-xl rounded-2xl bg-background-secondary p-4">
        <CampoTexto id="buscar-receita" rotulo="Buscar descrição" type="search" value={busca} onChange={(evento) => setBusca(evento.target.value)} placeholder="Ex.: salário" autoComplete="off" />
        {busca && <p className="mt-2 text-xs text-muted-foreground" role="status">{visiveis.length} receitas encontradas.</p>}
      </section>}
      {!consulta.data || !contas.data || !categorias.data ? (
        !consulta.error && <Carregando />
      ) : visiveis.length === 0 ? (
        <Vazio>Nenhuma receita prevista.</Vazio>
      ) : (
        <Card className="py-0">
          <CardContent className="px-0">
            <Table responsivo aria-label="Receitas previstas" role="table">
              <TableHeader>
                <TableRow>
                  <TableHead scope="col" className="w-28">Data</TableHead>
                  <TableHead scope="col">Descrição</TableHead>
                  <TableHead scope="col" className="text-right">Valor</TableHead>
                  <TableHead scope="col" className="text-right"><span className="sr-only">Ações</span></TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {visiveis.map((receita) => (
                  <Linha key={receita.id} receita={receita} contas={contas.data} categorias={categorias.data} />
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}
    </>
  );
}
