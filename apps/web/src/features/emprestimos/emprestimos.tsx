"use client";

import type { ContratoCredito, SincronizacaoCredito } from "@financeiro/shared";
import { useQuery } from "@tanstack/react-query";
import { PlusIcon, RefreshCwIcon } from "lucide-react";
import { useState } from "react";
import { Cabecalho } from "@/components/cabecalho";
import { CampoSelecao } from "@/components/campos";
import { AlertaErro, Consulta, Vazio } from "@/components/estados";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dinheiro } from "@/components/valor";
import { api } from "@/lib/api";
import { useAcao } from "@/lib/consultas";
import { formatarData } from "@/lib/formatos";
import { FormularioContrato, ROTULOS_CONTRATOS } from "./formulario-contrato";

function Valor({ centavos }: { centavos: number | null }) {
  return centavos === null ? "—" : <Dinheiro centavos={centavos} />;
}

export function Emprestimos() {
  const consulta = useQuery({ queryKey: ["contratos-credito"], queryFn: () => api.obter<ContratoCredito[]>("loans") });
  const sincronizar = useAcao(() => api.criar<SincronizacaoCredito>("loans/pluggy/sync"));
  const [formulario, setFormulario] = useState<{ alvo: ContratoCredito | null } | null>(null);
  const [soEmAberto, setSoEmAberto] = useState(true);
  const contratosVisiveis = soEmAberto
    ? consulta.data?.filter((contrato) => contrato.dataQuitacao === null && contrato.saldoDevedorCentavos !== 0)
    : consulta.data;
  const mensagemVazia = consulta.data?.length && soEmAberto ? "Nenhum contrato em aberto." : "Nenhum contrato cadastrado.";

  return (
    <>
      <Cabecalho titulo="Empréstimos e financiamentos">
        <Button variant="outline" disabled={sincronizar.isPending} onClick={() => sincronizar.mutate()}>
          <RefreshCwIcon aria-hidden="true" />
          {sincronizar.isPending ? "Sincronizando…" : "Sincronizar Pluggy"}
        </Button>
        <Button onClick={() => setFormulario({ alvo: null })}><PlusIcon aria-hidden="true" /> Novo contrato</Button>
      </Cabecalho>
      <AlertaErro erro={sincronizar.error} />
      {sincronizar.data && (
        <p role="status" className="text-sm text-muted-foreground">
          Cartões sincronizados: {sincronizar.data.cartoes}. Contratos sincronizados: {sincronizar.data.contratos}.
          {sincronizar.data.conexoesIgnoradas
            ? ` Conexões que não entraram na sincronização: ${sincronizar.data.conexoesIgnoradas}.`
            : null}
        </p>
      )}
      <div className="max-w-52">
        <CampoSelecao
          id="contratos-status"
          rotulo="Situação"
          value={soEmAberto ? "em-aberto" : "todos"}
          onChange={(evento) => setSoEmAberto(evento.target.value === "em-aberto")}
          opcoes={[
            { valor: "em-aberto", rotulo: "Em aberto" },
            { valor: "todos", rotulo: "Todos" },
          ]}
        />
      </div>
      <Consulta consulta={{ ...consulta, data: contratosVisiveis }}>
        {(contratos) => contratos.length === 0 ? <Vazio>{mensagemVazia}</Vazio> : (
          <Card className="py-0">
            <CardContent className="px-0">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Contrato</TableHead>
                    <TableHead>Vencimento final</TableHead>
                    <TableHead className="text-right">Valor contratado</TableHead>
                    <TableHead className="text-right">Saldo devedor</TableHead>
                    <TableHead className="text-right">Próxima parcela</TableHead>
                    <TableHead><span className="sr-only">Ações</span></TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {contratos.map((contrato) => (
                    <TableRow key={contrato.id}>
                      <TableCell className="min-w-52 whitespace-normal">
                        <div className="font-medium">{contrato.descricao}</div>
                        <div className="text-xs text-muted-foreground">
                          {contrato.instituicao} · {ROTULOS_CONTRATOS[contrato.tipo]}
                          {contrato.dataContrato && ` · ${formatarData(contrato.dataContrato)}`}
                        </div>
                        <div className="mt-1 flex flex-wrap gap-1">
                          <Badge variant="outline">{contrato.origem === "pluggy" ? "Pluggy" : "Manual"}</Badge>
                          {contrato.dataQuitacao && <Badge variant="secondary">Quitação em {formatarData(contrato.dataQuitacao)}</Badge>}
                        </div>
                      </TableCell>
                      <TableCell>{contrato.dataVencimento ? formatarData(contrato.dataVencimento) : "—"}</TableCell>
                      <TableCell className="text-right"><Valor centavos={contrato.valorContratadoCentavos} /></TableCell>
                      <TableCell className="text-right"><Valor centavos={contrato.saldoDevedorCentavos} /></TableCell>
                      <TableCell className="text-right"><Valor centavos={contrato.proximaParcelaCentavos} /></TableCell>
                      <TableCell className="text-right">
                        {contrato.origem === "manual" && (
                          <Button variant="ghost" size="sm" onClick={() => setFormulario({ alvo: contrato })}>Editar</Button>
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        )}
      </Consulta>
      {formulario && <FormularioContrato alvo={formulario.alvo} fechar={() => setFormulario(null)} />}
    </>
  );
}
