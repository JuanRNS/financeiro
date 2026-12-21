"use client";

import { hojeSP } from "@financeiro/shared";
import type { ConsultaEntradasPluggyDados, ContasEntradasPluggy, EntradaPluggy, ImportacaoEntradasPluggy } from "@financeiro/shared";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { CampoSelecao, CampoTexto } from "@/components/campos";
import { Confirmar } from "@/components/confirmar";
import { AlertaErro, Consulta, Vazio } from "@/components/estados";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dinheiro } from "@/components/valor";
import { api } from "@/lib/api";
import { useAcao, useCategorias, useContas } from "@/lib/consultas";
import { formatarData } from "@/lib/formatos";

export const CONTAS_ENTRADAS = ["pluggy", "entradas", "contas"] as const;

function FormularioEntradas({ contas }: { contas: ContasEntradasPluggy["contas"] }) {
  const locais = useContas();
  const categorias = useCategorias();
  const [origem, setOrigem] = useState(contas.length === 1 ? contas[0]?.id ?? "" : "");
  const [destino, setDestino] = useState("");
  const [categoriaId, setCategoriaId] = useState("");
  const [inicio, setInicio] = useState(() => `${hojeSP().slice(0, 7)}-01`);
  const [fim, setFim] = useState(hojeSP);
  const [selecionadas, setSelecionadas] = useState<Set<string>>(new Set());
  const [resultado, setResultado] = useState<ImportacaoEntradasPluggy | null>(null);
  const consultar = useMutation({
    mutationFn: (dados: ConsultaEntradasPluggyDados) => api.criar<EntradaPluggy[]>("pluggy/entradas/consultar", dados),
  });
  const importar = useAcao(async () => {
    if (!consultar.variables) return;
    const entradas = (consultar.data ?? [])
      .filter(({ id }) => selecionadas.has(id))
      .map(({ id, data, valorCentavos }) => ({ id, data, valorCentavos }));
    const resposta = await api.criar<ImportacaoEntradasPluggy>("pluggy/entradas/importar", {
      ...consultar.variables, categoriaId, entradas,
    });
    setResultado(resposta);
    setSelecionadas(new Set());
    consultar.reset();
  });

  const contaOrigem = contas.find(({ id }) => id === origem);
  const destinos = (locais.data ?? []).filter((conta) => conta.ativo && conta.tipo === "corrente");
  const receitas = (categorias.data ?? []).filter((categoria) => categoria.tipo === "receita");
  const carregando = consultar.isPending || importar.isPending;

  function limparConsulta() {
    consultar.reset();
    setSelecionadas(new Set());
    setResultado(null);
  }

  return (
    <>
      <AlertaErro erro={locais.error ?? categorias.error} />
      <form onSubmit={(evento) => {
        evento.preventDefault();
        if (contaOrigem && !carregando) {
          limparConsulta();
          consultar.mutate({ itemId: contaOrigem.itemId, contaPluggyId: origem, contaId: destino, inicio, fim });
        }
      }}>
        <fieldset disabled={carregando} className="grid min-w-0 gap-4 sm:grid-cols-2">
          <CampoSelecao id="entradas-banco" rotulo="Conta no banco" value={origem} vazio="Selecione a conta" required
            opcoes={contas.map(({ id, instituicao, nome, final, itemId }) => ({
              valor: id,
              rotulo: `${instituicao} · ${nome}${final ? ` · final ${final}` : ""} · vínculo ${itemId.slice(-8)}`,
            }))}
            onChange={(evento) => { setOrigem(evento.target.value); limparConsulta(); }} />
          <CampoSelecao id="entradas-destino" rotulo="Conta no Financeiro" value={destino} vazio="Selecione o destino" required
            opcoes={destinos.map(({ id, nome }) => ({ valor: id, rotulo: nome }))}
            dica={locais.isSuccess && !destinos.length ? "Cadastre uma conta corrente ativa em Contas e cartões." : undefined}
            onChange={(evento) => { setDestino(evento.target.value); limparConsulta(); }} />
          <CampoTexto id="entradas-inicio" rotulo="De" type="date" value={inicio} max={fim} required
            onChange={(evento) => { setInicio(evento.target.value); limparConsulta(); }} />
          <CampoTexto id="entradas-fim" rotulo="Até" type="date" value={fim} min={inicio} max={hojeSP()} required
            onChange={(evento) => { setFim(evento.target.value); limparConsulta(); }} />
          <div>
            <Button type="submit" variant="outline" disabled={!contaOrigem || !destino || carregando}>
              {consultar.isPending ? "Consultando…" : "Consultar entradas"}
            </Button>
          </div>
        </fieldset>
      </form>
      <AlertaErro erro={consultar.error} />
      {resultado && <p role="status" className="text-sm">Receitas importadas: {resultado.importadas}. Já importadas: {resultado.jaImportadas}.</p>}
      {consultar.data && (consultar.data.length === 0 ? (
        <Vazio>Nenhuma entrada nova no período selecionado.</Vazio>
      ) : (
        <fieldset disabled={importar.isPending} className="grid min-w-0 gap-4">
          <legend className="mb-2 text-base font-semibold">Entradas para revisar</legend>
          <p className="text-sm text-muted-foreground">Marque as receitas que quer lançar. Deixe transferências entre suas contas e entradas já lançadas desmarcadas.</p>
          <ul className="divide-y rounded-xl border">
            {consultar.data.map((entrada) => (
              <li key={entrada.id} className="flex items-center justify-between gap-3 p-3">
                <label className="flex min-h-11 min-w-0 flex-1 cursor-pointer items-center gap-3">
                  <input type="checkbox" className="size-5 shrink-0 accent-primary" checked={selecionadas.has(entrada.id)}
                    onChange={(evento) => {
                      const marcada = evento.target.checked;
                      setSelecionadas((atuais) => {
                        const proximas = new Set(atuais);
                        if (marcada) proximas.add(entrada.id);
                        else proximas.delete(entrada.id);
                        return proximas;
                      });
                    }} />
                  <span className="min-w-0 wrap-anywhere text-sm">
                    <span className="block font-medium">{entrada.descricao}</span>
                    <span className="block text-muted-foreground">{formatarData(entrada.data)}</span>
                    {entrada.possivelDuplicata && <span className="block text-[var(--warning)]">Possível duplicidade</span>}
                  </span>
                </label>
                <Dinheiro centavos={entrada.valorCentavos} className="max-w-[45%] shrink-0 text-right text-sm" />
              </li>
            ))}
          </ul>
          <div className="grid items-end gap-4 sm:grid-cols-[minmax(0,1fr)_auto]">
            <CampoSelecao id="entradas-categoria" rotulo="Categoria de receita" value={categoriaId} vazio="Selecione a categoria"
              opcoes={receitas.map(({ id, nome }) => ({ valor: id, rotulo: nome }))}
              dica={categorias.isSuccess && !receitas.length ? "Cadastre uma categoria de receita em Categorias." : undefined}
              onChange={(evento) => setCategoriaId(evento.target.value)} />
            <Confirmar
              gatilho={<Button type="button" disabled={!categoriaId || !selecionadas.size || selecionadas.size > 500}>
                Importar selecionadas{selecionadas.size > 0 && ` (${selecionadas.size})`}
              </Button>}
              titulo="Importar entradas como receitas?"
              descricao={`Ao importar, o Financeiro registra as entradas selecionadas como receitas confirmadas em ${destinos.find(({ id }) => id === destino)?.nome ?? "sua conta"}.`}
              rotuloConfirmar="Importar receitas"
              variante="default"
              aoConfirmar={() => importar.mutateAsync()}
            />
          </div>
          {selecionadas.size > 500 && <p role="status" className="text-sm">Selecione até 500 entradas por importação.</p>}
        </fieldset>
      ))}
    </>
  );
}

export function EntradasBancarias({ disponivel }: { disponivel: boolean }) {
  const [aberto, setAberto] = useState(false);
  const consulta = useQuery({
    queryKey: CONTAS_ENTRADAS,
    queryFn: () => api.obter<ContasEntradasPluggy>("pluggy/entradas/contas"),
    enabled: aberto && disponivel,
    staleTime: 60_000,
  });

  return (
    <Card>
      <CardHeader>
        <CardTitle>Entradas bancárias</CardTitle>
        <CardDescription>Consulte os créditos das contas conectadas e importe como receitas as entradas selecionadas.</CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4">
        {aberto && disponivel ? (
          <Consulta consulta={consulta}>
            {({ contas, falhas }) => (
              <>
                {falhas > 0 && <p role="status" className="text-sm text-muted-foreground">Conexões que a Pluggy não retornou: {falhas}.</p>}
                {contas.length ? <FormularioEntradas contas={contas} /> : <Vazio>Nenhuma conta bancária em reais disponível.</Vazio>}
                <div><Button variant="ghost" onClick={() => setAberto(false)}>Fechar consulta de entradas</Button></div>
              </>
            )}
          </Consulta>
        ) : <div><Button variant="outline" disabled={!disponivel} onClick={() => setAberto(true)}>Consultar entradas bancárias</Button></div>}
      </CardContent>
    </Card>
  );
}
