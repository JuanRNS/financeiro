"use client";

import { conexaoPluggySchema, MEU_PLUGGY_CONNECTOR_ID } from "@financeiro/shared";
import type { ConexaoPluggy, ConexaoPluggyDados, ConexoesPluggy, EstadoConexaoPluggy, SincronizacaoCredito, TokenPluggy } from "@financeiro/shared";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { LinkIcon, RefreshCwIcon } from "lucide-react";
import type { PluggyConnect } from "pluggy-connect-sdk";
import { useEffect, useRef, useState } from "react";
import { Cabecalho } from "@/components/cabecalho";
import { CampoTexto } from "@/components/campos";
import { Confirmar } from "@/components/confirmar";
import { DialogoFormulario } from "@/components/dialogo-formulario";
import { AlertaErro, Consulta, Vazio } from "@/components/estados";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { api } from "@/lib/api";
import { useAcao } from "@/lib/consultas";
import { formatarData } from "@/lib/formatos";
import { errosPorCampo } from "@/lib/validacao";
import type { ErrosDeCampo } from "@/lib/validacao";
import { CONTAS_ENTRADAS, EntradasBancarias } from "./entradas-bancarias";
import { PendenciasSincronizacao } from "./pendencias-sincronizacao";

const CONSULTA = ["pluggy", "conexoes"] as const;

function resumoConexoesIgnoradas(dados: SincronizacaoCredito): string | null {
  if (!dados.conexoesIgnoradas) return null;
  const motivos = dados.motivosConexoesIgnoradas;
  if (!motivos) return `Conexões ignoradas: ${dados.conexoesIgnoradas}.`;
  const detalhes = [
    motivos.repetidas > 0 && `${motivos.repetidas} da mesma instituição`,
    motivos.semContas > 0 && `${motivos.semContas} sem contas disponíveis`,
    motivos.semInstituicao > 0 && `${motivos.semInstituicao} sem instituição identificada`,
  ].filter(Boolean);
  return `Conexões ignoradas: ${dados.conexoesIgnoradas} (${detalhes.join(", ")}).`;
}

const ESTADO_CONEXAO: Record<string, string> = {
  UPDATED: "Conectado",
  UPDATING: "Atualizando",
  WAITING_USER_INPUT: "Aguardando autorização",
  LOGIN_ERROR: "Requer atenção",
  OUTDATED: "Desatualizado",
  INDISPONIVEL: "Não foi possível consultar",
};

function CadastroPorId({ fechar, aoSalvar }: { fechar: () => void; aoSalvar: (conexao: ConexaoPluggy) => void }) {
  const [itemId, setItemId] = useState("");
  const [instituicao, setInstituicao] = useState("");
  const [erros, setErros] = useState<ErrosDeCampo>({});
  const cadastro = useAcao((dados: ConexaoPluggyDados) => api.criar<ConexaoPluggy>("pluggy/conexoes", dados), (conexao) => {
    aoSalvar(conexao);
    fechar();
  });

  function salvar() {
    const dados = conexaoPluggySchema.safeParse({
      itemId: itemId.trim(),
      ...(instituicao.trim() && { instituicao: instituicao.trim() }),
    });
    setErros(dados.success ? {} : errosPorCampo(dados.error));
    if (dados.success) cadastro.mutate(dados.data);
  }

  return (
    <DialogoFormulario
      titulo="Importar por Item ID"
      descricao="Use o ID de uma conexão MeuPluggy já vinculada a esta aplicação no Dashboard da Pluggy."
      aberto
      aoMudar={(aberto) => { if (!aberto) fechar(); }}
      aoEnviar={salvar}
      enviando={cadastro.isPending}
      erro={cadastro.error}
    >
      <CampoTexto id="pluggy-item-id" rotulo="Item ID" autoComplete="off" value={itemId}
        onChange={(evento) => setItemId(evento.target.value)} erro={erros.itemId} />
      <CampoTexto id="pluggy-instituicao" rotulo="Instituição (opcional)" value={instituicao}
        onChange={(evento) => setInstituicao(evento.target.value)} erro={erros.instituicao} />
    </DialogoFormulario>
  );
}

export function ConexoesBancarias() {
  const queryClient = useQueryClient();
  const consulta = useQuery({ queryKey: CONSULTA, queryFn: () => api.obter<ConexoesPluggy>("pluggy/conexoes") });
  const sincronizar = useAcao(() => api.criar<SincronizacaoCredito>("loans/pluggy/sync"));
  const widget = useRef<PluggyConnect | null>(null);
  const montado = useRef(false);
  const [abrindo, setAbrindo] = useState(false);
  const [cadastrando, setCadastrando] = useState(false);
  const [erro, setErro] = useState<unknown>(null);
  const [mensagem, setMensagem] = useState<string | null>(null);
  const [pendente, setPendente] = useState<ConexaoPluggyDados | null>(null);
  const solicitacaoAtual = useRef<symbol | null>(null);
  const emConfirmacao = useRef(new Set<string>());
  const sincronizacaoDisponivel = !!consulta.data?.configurada && consulta.data.conexoes.some((conexao) => conexao.ativa !== false);

  useEffect(() => {
    montado.current = true;
    return () => {
      montado.current = false;
      solicitacaoAtual.current = null;
      const atual = widget.current;
      widget.current = null;
      if (atual) void atual.destroy().catch(() => undefined);
    };
  }, []);

  function mostrarSalvo(conexao: ConexaoPluggy) {
    if (conexao.ativa === false) {
      setMensagem("Essa conexão está desativada. Use Reativar na lista para voltar a sincronizá-la.");
    } else {
      setMensagem(conexao.status === "UPDATED" ? `${conexao.instituicao} registrado.` : "Conexão registrada. Acompanhe a situação na lista.");
    }
  }

  async function alternarEstado(conexao: ConexaoPluggy) {
    const { ativa } = await api.atualizar<EstadoConexaoPluggy>(`pluggy/conexoes/${conexao.itemId}`, { ativa: conexao.ativa === false });
    sincronizar.reset();
    await queryClient.cancelQueries({ queryKey: CONTAS_ENTRADAS });
    await queryClient.invalidateQueries({ queryKey: ["pluggy"] });
    setMensagem(ativa ? `Conexão de ${conexao.instituicao} reativada.` : `Conexão de ${conexao.instituicao} desativada.`);
  }

  async function registrar(dados: ConexaoPluggyDados) {
    if (emConfirmacao.current.has(dados.itemId)) return;
    emConfirmacao.current.add(dados.itemId);
    setErro(null);
    try {
      const conexao = await api.criar<ConexaoPluggy>("pluggy/conexoes", dados);
      setPendente((atual) => atual?.itemId === dados.itemId ? null : atual);
      await queryClient.invalidateQueries({ queryKey: ["pluggy"] });
      if (montado.current) mostrarSalvo(conexao);
    } catch (falha) {
      if (montado.current) {
        setPendente(dados);
        setErro(falha);
      }
    } finally {
      emConfirmacao.current.delete(dados.itemId);
    }
  }

  async function conectar() {
    if (solicitacaoAtual.current || widget.current) return;
    const solicitacao = Symbol();
    solicitacaoAtual.current = solicitacao;
    setAbrindo(true);
    setMensagem(null);
    setErro(null);
    try {
      const [{ PluggyConnect }, { accessToken }] = await Promise.all([
        import("pluggy-connect-sdk"),
        api.criar<TokenPluggy>("pluggy/connect-token"),
      ]);
      if (!montado.current || solicitacaoAtual.current !== solicitacao) return;
      const instancia = new PluggyConnect({
        connectToken: accessToken,
        connectorIds: [MEU_PLUGGY_CONNECTOR_ID],
        selectedConnectorId: MEU_PLUGGY_CONNECTOR_ID,
        language: "pt",
        onSuccess: ({ item }) => registrar({ itemId: item.id, connectToken: accessToken }),
        onError: ({ code, data }) => {
          if (code === "CONNECT_EMBED_ORIGIN_NOT_ALLOWED") {
            setErro(new Error("A Pluggy bloqueou esta origem. Adicione o endereço do Financeiro aos domínios permitidos do Connect."));
          } else if (code === "ITEM_USER_ALREADY_EXISTS") {
            setErro(new Error("A Pluggy já tem um vínculo para esta conta. Confira a lista abaixo ou importe o Item ID do banco que falta."));
          } else if (data?.item?.executionStatus === "USER_AUTHORIZATION_PENDING") {
            return registrar({ itemId: data.item.id, connectToken: accessToken });
          } else {
            setErro(new Error("A Pluggy não concluiu a conexão. Confira a mensagem no widget."));
          }
        },
        onClose: () => {
          if (widget.current === instancia) widget.current = null;
        },
      });
      widget.current = instancia;
      await instancia.init();
    } catch (falha) {
      if (montado.current && solicitacaoAtual.current === solicitacao) {
        widget.current = null;
        setErro(falha);
      }
    } finally {
      if (solicitacaoAtual.current === solicitacao) {
        solicitacaoAtual.current = null;
        setAbrindo(false);
      }
    }
  }

  return (
    <>
      <Cabecalho titulo="Conexões bancárias" descricao="Vincule ao Financeiro as contas autorizadas no Meu Pluggy.">
        <Button variant="ghost" asChild>
          <a href="https://meu.pluggy.ai/" target="_blank" rel="noreferrer">Autorizar banco no Meu Pluggy</a>
        </Button>
        <Button variant="outline" disabled={!consulta.data?.configurada} onClick={() => setCadastrando(true)}>
          Importar por Item ID
        </Button>
        <Button disabled={abrindo || !consulta.data?.configurada} onClick={() => void conectar()}>
          <LinkIcon aria-hidden="true" /> {abrindo ? "Abrindo…" : "Conectar banco"}
        </Button>
      </Cabecalho>
      <AlertaErro erro={erro} />
      {pendente && (
        <div>
          <Button variant="outline" size="sm" onClick={() => void registrar(pendente)}>Tentar salvar conexão novamente</Button>
        </div>
      )}
      {mensagem && <p role="status" className="text-sm text-muted-foreground">{mensagem}</p>}
      {consulta.data?.configurada === false && (
        <p role="status" className="rounded-lg border bg-muted/50 p-3 text-sm text-muted-foreground">
          Configure as credenciais da Pluggy no servidor para conectar bancos e atualizar a situação dos vínculos.
        </p>
      )}
      <Consulta consulta={consulta}>
        {({ configurada, conexoes }) => conexoes.length === 0 ? (
          <Vazio>Nenhum banco conectado.</Vazio>
        ) : (
          <Card className="py-0">
            <CardContent className="px-0">
              <Table responsivo aria-label="Instituições conectadas">
                <TableHeader>
                  <TableRow>
                    <TableHead>Instituição</TableHead>
                    <TableHead>Situação</TableHead>
                    <TableHead>Consentimento até</TableHead>
                    <TableHead className="text-right">
                      <Button variant="ghost" size="sm" disabled={!configurada || consulta.isFetching} onClick={() => void consulta.refetch()}>
                        <RefreshCwIcon aria-hidden="true" /> Atualizar
                      </Button>
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {conexoes.map((conexao) => {
                    const ativa = conexao.ativa !== false;
                    const referencia = conexao.itemId.slice(-8);
                    const acao = ativa ? "Desativar" : "Reativar";
                    return (
                      <TableRow key={conexao.itemId}>
                        <TableCell data-label="Instituição">
                          <div className="font-medium">{conexao.instituicao}</div>
                          <div className="text-xs text-muted-foreground">
                            Vínculo {referencia}{conexao.criadaEm && ` · ${formatarData(conexao.criadaEm.slice(0, 10))}`}
                          </div>
                        </TableCell>
                        <TableCell data-label="Situação">
                          <Badge variant={ativa && conexao.status === "UPDATED" ? "secondary" : "outline"}>
                            {ativa ? (ESTADO_CONEXAO[conexao.status] ?? "Situação não identificada") : "Desativada"}
                          </Badge>
                        </TableCell>
                        <TableCell data-label="Consentimento até">
                          {conexao.consentimentoAte ? formatarData(conexao.consentimentoAte.slice(0, 10)) : "—"}
                        </TableCell>
                        <TableCell data-label="Ações" className="text-right">
                          <Confirmar
                            gatilho={<Button variant="ghost" size="sm" aria-label={`${acao} ${conexao.instituicao}, vínculo ${referencia}`}>{acao}</Button>}
                            titulo={`${acao} conexão?`}
                            descricao={ativa
                              ? `O Financeiro vai pausar as atualizações de ${conexao.instituicao} (vínculo ${referencia}) e manter o histórico já importado. A autorização bancária é gerenciada no Meu Pluggy.`
                              : `O vínculo ${referencia} de ${conexao.instituicao} voltará a participar das sincronizações.`}
                            rotuloConfirmar={`${acao} conexão`}
                            variante={ativa ? "destructive" : "default"}
                            aoConfirmar={() => alternarEstado(conexao)}
                          />
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        )}
      </Consulta>
      <Card>
        <CardHeader>
          <CardTitle>Sincronização de crédito</CardTitle>
          <CardDescription>Importe cartões, empréstimos e financiamentos dos bancos conectados.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-3">
          <div>
            <Button variant="outline" disabled={sincronizar.isPending || !sincronizacaoDisponivel} onClick={() => sincronizar.mutate()}>
              <RefreshCwIcon aria-hidden="true" />
              {sincronizar.isPending ? "Sincronizando…" : "Sincronizar cartões e contratos"}
            </Button>
          </div>
          <AlertaErro erro={sincronizar.error} />
          {sincronizar.isSuccess && (
            <p role="status" className="text-sm text-muted-foreground">
              Cartões sincronizados: {sincronizar.data.cartoes}. Contratos sincronizados: {sincronizar.data.contratos}.
              {" "}{resumoConexoesIgnoradas(sincronizar.data)}
            </p>
          )}
        </CardContent>
      </Card>
      <EntradasBancarias disponivel={sincronizacaoDisponivel} />
      <PendenciasSincronizacao />
      {cadastrando && <CadastroPorId fechar={() => setCadastrando(false)} aoSalvar={mostrarSalvo} />}
    </>
  );
}
