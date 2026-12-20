"use client";

import { PlusIcon, RefreshCwIcon } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { AcoesRegistro } from "@/components/acoes-registro";
import { Cabecalho } from "@/components/cabecalho";
import { Confirmar } from "@/components/confirmar";
import { AlertaErro, Consulta, Vazio } from "@/components/estados";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dinheiro } from "@/components/valor";
import { api } from "@/lib/api";
import { useAcao, useContas } from "@/lib/consultas";
import type { Conta } from "@/lib/tipos";
import { FormularioConta, ROTULO_TIPO_CONTA } from "./formulario-conta";

const DATA_SALDO = new Intl.DateTimeFormat("pt-BR", {
  timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit",
});

type Formulario = { alvo: Conta | null } | null;

function Acoes({ conta, aoEditar }: { conta: Conta; aoEditar: () => void }) {
  const ativar = useAcao((ativo: boolean) => api.atualizar(`accounts/${conta.id}`, { ativo }));
  return (
    <AcoesRegistro nome={conta.nome}>
      {(fechar) => <>
        {conta.cartao?.extratoPluggy && (
          <Button variant="outline" asChild>
            <Link href={`/contas/${conta.id}/extrato`} onClick={() => fechar()}>Faturas e gastos</Link>
          </Button>
        )}
        <Button variant="outline" onClick={() => fechar(aoEditar)}>Editar conta</Button>
        {conta.ativo ? (
          <Confirmar
            gatilho={<Button variant="destructive">Desativar conta</Button>}
            titulo={`Desativar ${conta.nome}?`}
            descricao="A conta some dos formulários e deixa de gerar recorrências. O histórico continua guardado e ela pode ser reativada."
            rotuloConfirmar="Desativar"
            aoConfirmar={async () => { await ativar.mutateAsync(false); fechar(); }}
          />
        ) : (
          <Button disabled={ativar.isPending} onClick={() => ativar.mutate(true, { onSuccess: () => fechar() })}>
            {ativar.isPending ? "Reativando…" : "Reativar conta"}
          </Button>
        )}
        <AlertaErro erro={conta.ativo ? undefined : ativar.error} />
      </>}
    </AcoesRegistro>
  );
}

function Nome({ conta }: { conta: Conta }) {
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-2">
      <span className="min-w-0 font-medium wrap-anywhere">{conta.nome}</span>
      {!conta.ativo && <Badge variant="outline">Inativa</Badge>}
    </div>
  );
}

export function Contas() {
  const consulta = useContas();
  const atualizarSaldos = useAcao(() => api.criar<{ atualizados: number; falhas: number }>("pluggy/saldos/atualizar"));
  const [formulario, setFormulario] = useState<Formulario>(null);

  return (
    <>
      <Cabecalho titulo="Contas e cartões" descricao="Contas não são excluídas: desative as que não usa mais.">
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
                <CardHeader className="flex flex-wrap justify-between gap-3">
                  <div className="grid gap-1">
                    <CardTitle>Contas bancárias</CardTitle>
                    <p className="text-sm text-muted-foreground">Inclui contas correntes, carteiras e benefícios.</p>
                  </div>
                  {comuns.some((conta) => conta.ativo && conta.saldoOrigem === "pluggy") && (
                    <Button variant="outline" size="sm" disabled={atualizarSaldos.isPending} onClick={() => atualizarSaldos.mutate()}>
                      <RefreshCwIcon aria-hidden="true" /> {atualizarSaldos.isPending ? "Consultando…" : "Consultar saldos na Pluggy"}
                    </Button>
                  )}
                </CardHeader>
                {(atualizarSaldos.error || atualizarSaldos.data) && (
                  <div className="px-5">
                    <AlertaErro erro={atualizarSaldos.error} />
                    {atualizarSaldos.data && (
                      <p role="status" className="text-sm text-muted-foreground">
                        Saldos recebidos: {atualizarSaldos.data.atualizados}. Conexões com falha: {atualizarSaldos.data.falhas}.
                      </p>
                    )}
                  </div>
                )}
                <CardContent className="px-0">
                  {comuns.length === 0 ? (
                    <div className="px-4 pb-4"><Vazio>Nenhuma conta cadastrada.</Vazio></div>
                  ) : (
                    <Table responsivo aria-label="Contas bancárias">
                      <TableHeader>
                        <TableRow>
                          <TableHead>Conta</TableHead>
                          <TableHead>Tipo</TableHead>
                          <TableHead className="text-right">Saldo</TableHead>
                          <TableHead className="text-right"><span className="sr-only">Ações</span></TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {comuns.map((conta) => (
                          <TableRow key={conta.id} className={conta.ativo ? undefined : "text-muted-foreground"}>
                            <TableCell data-label="Conta"><Nome conta={conta} /></TableCell>
                            <TableCell data-label="Tipo">{ROTULO_TIPO_CONTA[conta.tipo]}</TableCell>
                            <TableCell data-label="Saldo" className="text-right">
                              {conta.saldoCentavos == null ? (
                                <span className="text-sm text-muted-foreground">Indisponível</span>
                              ) : (
                                <div>
                                  <Dinheiro centavos={conta.saldoCentavos} className={conta.saldoCentavos < 0 ? "text-gasto" : undefined} />
                                  {conta.saldoOrigem === "pluggy" && (
                                    <p className="text-xs text-muted-foreground">
                                      Saldo disponível via Pluggy
                                      {conta.saldoAtualizadoEm && (
                                        <> · <time dateTime={conta.saldoAtualizadoEm}>{DATA_SALDO.format(new Date(conta.saldoAtualizadoEm))}</time></>
                                      )}
                                    </p>
                                  )}
                                </div>
                              )}
                            </TableCell>
                            <TableCell data-label="Ações" className="text-right"><Acoes conta={conta} aoEditar={() => setFormulario({ alvo: conta })} /></TableCell>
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
                  <p className="text-sm text-muted-foreground">Acesse extratos e acompanhe fechamento e vencimento.</p>
                </CardHeader>
                <CardContent className="px-0">
                  {cartoes.length === 0 ? (
                    <div className="px-4 pb-4"><Vazio>Nenhum cartão cadastrado.</Vazio></div>
                  ) : (
                    <Table responsivo aria-label="Cartões de crédito">
                      <TableHeader>
                        <TableRow>
                          <TableHead>Nome</TableHead>
                          <TableHead className="text-right">Fecha dia</TableHead>
                          <TableHead className="text-right">Vence dia</TableHead>
                          <TableHead className="text-right">Limite</TableHead>
                          <TableHead className="text-right"><span className="sr-only">Ações</span></TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {cartoes.map((conta) => (
                          <TableRow key={conta.id} className={conta.ativo ? undefined : "text-muted-foreground"}>
                            <TableCell data-label="Cartão"><Nome conta={conta} /></TableCell>
                            <TableCell data-label="Fecha dia" className="valor">{conta.cartao?.diaFechamento ?? "—"}</TableCell>
                            <TableCell data-label="Vence dia" className="valor">{conta.cartao?.diaVencimento ?? "—"}</TableCell>
                            <TableCell data-label="Limite" className="text-right">
                              {conta.cartao?.limiteCentavos == null
                                ? <span className="text-sm text-muted-foreground">Sem limite fixo</span>
                                : <Dinheiro centavos={conta.cartao.limiteCentavos} />}
                            </TableCell>
                            <TableCell data-label="Ações" className="text-right"><Acoes conta={conta} aoEditar={() => setFormulario({ alvo: conta })} /></TableCell>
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
