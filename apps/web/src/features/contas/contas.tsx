"use client";

import { PlusIcon } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Cabecalho } from "@/components/cabecalho";
import { Confirmar } from "@/components/confirmar";
import { Consulta, Vazio } from "@/components/estados";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dinheiro } from "@/components/valor";
import { api } from "@/lib/api";
import { useAcao, useContas } from "@/lib/consultas";
import type { Conta } from "@/lib/tipos";
import { FormularioConta, ROTULO_TIPO_CONTA } from "./formulario-conta";

type Formulario = { alvo: Conta | null } | null;

function Acoes({ conta, aoEditar }: { conta: Conta; aoEditar: () => void }) {
  const ativar = useAcao((ativo: boolean) => api.atualizar(`accounts/${conta.id}`, { ativo }));
  return (
    <div className="flex flex-wrap justify-end gap-1">
      {conta.cartao?.extratoPluggy && (
        <Button variant="ghost" size="sm" asChild>
          <Link href={`/contas/${conta.id}/extrato`}>Faturas e gastos</Link>
        </Button>
      )}
      <Button variant="ghost" size="sm" onClick={aoEditar}>
        Editar
      </Button>
      {conta.ativo ? (
        <Confirmar
          gatilho={
            <Button variant="ghost" size="sm" className="text-destructive">
              Desativar
            </Button>
          }
          titulo={`Desativar ${conta.nome}?`}
          descricao="A conta some dos formulários e deixa de gerar recorrências. O histórico continua guardado e ela pode ser reativada."
          rotuloConfirmar="Desativar"
          aoConfirmar={() => ativar.mutateAsync(false)}
        />
      ) : (
        <Button variant="ghost" size="sm" disabled={ativar.isPending} onClick={() => ativar.mutate(true)}>
          Reativar
        </Button>
      )}
    </div>
  );
}

function Nome({ conta }: { conta: Conta }) {
  return (
    <div className="flex items-center gap-2">
      <span className="font-medium">{conta.nome}</span>
      {!conta.ativo && <Badge variant="outline">Inativa</Badge>}
    </div>
  );
}

export function Contas() {
  const consulta = useContas();
  const [formulario, setFormulario] = useState<Formulario>(null);

  return (
    <>
      <Cabecalho titulo="Contas e cartões" descricao="Contas não são excluídas: desative as que não usa mais.">
        <Button variant="outline" asChild><Link href="/contas/conexoes">Conexões bancárias</Link></Button>
        <Button onClick={() => setFormulario({ alvo: null })}>
          <PlusIcon aria-hidden="true" />
          Nova conta
        </Button>
      </Cabecalho>
      <Consulta consulta={consulta}>
        {(contas) => {
          const comuns = contas.filter((c) => c.tipo !== "cartao");
          const cartoes = contas.filter((c) => c.tipo === "cartao");
          return (
            <div className="grid gap-6">
              <Card className="pb-0">
                <CardHeader>
                  <CardTitle>Contas</CardTitle>
                </CardHeader>
                <CardContent className="px-0">
                  {comuns.length === 0 ? (
                    <div className="px-4 pb-4"><Vazio>Nenhuma conta cadastrada.</Vazio></div>
                  ) : (
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Nome</TableHead>
                          <TableHead className="hidden sm:table-cell">Tipo</TableHead>
                          <TableHead className="text-right">Saldo</TableHead>
                          <TableHead className="text-right"><span className="sr-only">Ações</span></TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {comuns.map((conta) => (
                          <TableRow key={conta.id} className={conta.ativo ? undefined : "text-muted-foreground"}>
                            <TableCell><Nome conta={conta} /></TableCell>
                            <TableCell className="hidden sm:table-cell">{ROTULO_TIPO_CONTA[conta.tipo]}</TableCell>
                            <TableCell className="text-right">
                              <Dinheiro centavos={conta.saldoCentavos ?? 0} className={(conta.saldoCentavos ?? 0) < 0 ? "text-gasto" : undefined} />
                            </TableCell>
                            <TableCell><Acoes conta={conta} aoEditar={() => setFormulario({ alvo: conta })} /></TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  )}
                </CardContent>
              </Card>
              <Card className="pb-0">
                <CardHeader>
                  <CardTitle>Cartões de crédito</CardTitle>
                </CardHeader>
                <CardContent className="px-0">
                  {cartoes.length === 0 ? (
                    <div className="px-4 pb-4"><Vazio>Nenhum cartão cadastrado.</Vazio></div>
                  ) : (
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Nome</TableHead>
                          <TableHead className="text-right">Fecha dia</TableHead>
                          <TableHead className="text-right">Vence dia</TableHead>
                          <TableHead className="hidden text-right sm:table-cell">Limite</TableHead>
                          <TableHead className="text-right"><span className="sr-only">Ações</span></TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {cartoes.map((conta) => (
                          <TableRow key={conta.id} className={conta.ativo ? undefined : "text-muted-foreground"}>
                            <TableCell><Nome conta={conta} /></TableCell>
                            <TableCell className="valor">{conta.cartao?.diaFechamento ?? "—"}</TableCell>
                            <TableCell className="valor">{conta.cartao?.diaVencimento ?? "—"}</TableCell>
                            <TableCell className="hidden text-right sm:table-cell">
                              {conta.cartao?.limiteCentavos == null
                                ? <span className="text-sm text-muted-foreground">Sem limite fixo</span>
                                : <Dinheiro centavos={conta.cartao.limiteCentavos} />}
                            </TableCell>
                            <TableCell><Acoes conta={conta} aoEditar={() => setFormulario({ alvo: conta })} /></TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  )}
                </CardContent>
              </Card>
            </div>
          );
        }}
      </Consulta>
      {formulario && <FormularioConta key={formulario.alvo?.id ?? "nova"} alvo={formulario.alvo} aoFechar={() => setFormulario(null)} />}
    </>
  );
}
