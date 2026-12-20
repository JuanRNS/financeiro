"use client";

import type { TipoTransacao } from "@financeiro/shared";
import { useQuery } from "@tanstack/react-query";
import { ChevronDownIcon, PlusIcon, SlidersHorizontalIcon } from "lucide-react";
import { useState } from "react";
import { Cabecalho } from "@/components/cabecalho";
import { CampoSelecao, CampoTexto } from "@/components/campos";
import { AlertaErro, Carregando, Vazio } from "@/components/estados";
import { SeletorMes, useMesDaUrl } from "@/components/seletor-mes";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { api } from "@/lib/api";
import { chaves, useCategorias, useContas, useFaturas } from "@/lib/consultas";
import type { Lancamento } from "@/lib/tipos";
import { FormularioLancamento } from "./formulario-lancamento";
import { TabelaLancamentos } from "./tabela-lancamentos";

type Formulario = { alvo: Lancamento | null } | null;

const FILTRO_TIPO: { valor: TipoTransacao; rotulo: string }[] = [
  { valor: "gasto", rotulo: "Gastos" },
  { valor: "receita", rotulo: "Receitas" },
  { valor: "transferencia", rotulo: "Transferências" },
];

function normalizarBusca(texto: string): string {
  return texto.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("pt-BR");
}

export function Lancamentos() {
  const [mes, mudarMes] = useMesDaUrl();
  const [contaId, setContaId] = useState("");
  const [tipo, setTipo] = useState<TipoTransacao | "">("");
  const [busca, setBusca] = useState("");
  const [ocultarCancelados, setOcultarCancelados] = useState(false);
  const [formulario, setFormulario] = useState<Formulario>(null);

  const contas = useContas();
  const categorias = useCategorias();
  const faturas = useFaturas();
  const consulta = useQuery({
    queryKey: chaves.lancamentos(mes, contaId),
    queryFn: () => api.obter<Lancamento[]>(`transactions?${new URLSearchParams({ mes, ...(contaId && { accountId: contaId }) })}`),
  });

  const termo = normalizarBusca(busca.trim());
  const filtrosAtivos = Number(Boolean(contaId)) + Number(Boolean(tipo)) + Number(ocultarCancelados);
  const visiveis = (consulta.data ?? []).filter((lancamento) =>
    (!tipo || lancamento.tipo === tipo) &&
    !(ocultarCancelados && lancamento.status === "cancelada") &&
    (!termo || normalizarBusca(lancamento.descricao).includes(termo)),
  );
  const pronto = consulta.data && contas.data && categorias.data && faturas.data;

  return (
    <>
      <Cabecalho titulo="Lançamentos" descricao="Gastos, receitas e transferências do mês de competência.">
        <SeletorMes mes={mes} aoMudar={mudarMes} />
        <Button onClick={() => setFormulario({ alvo: null })} disabled={!contas.data || !categorias.data}>
          <PlusIcon aria-hidden="true" />
          Novo lançamento
        </Button>
      </Cabecalho>

      <section aria-label="Filtros de lançamentos" className="grid gap-3 rounded-2xl bg-background-secondary p-4">
        <CampoTexto
          id="buscar-lancamento"
          rotulo="Buscar descrição"
          type="search"
          value={busca}
          onChange={(evento) => setBusca(evento.target.value)}
          placeholder="Ex.: mercado"
          autoComplete="off"
        />
        <details className="group">
          <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 rounded-lg px-2 text-sm font-medium hover:bg-surface-hover [&::-webkit-details-marker]:hidden">
            <SlidersHorizontalIcon className="size-4" aria-hidden="true" />
            Filtros{filtrosAtivos > 0 && ` (${filtrosAtivos} ativos)`}
            <ChevronDownIcon className="ml-auto size-4 group-open:rotate-180" aria-hidden="true" />
          </summary>
          <div className="grid items-end gap-3 pt-3 sm:grid-cols-[repeat(2,minmax(0,1fr))] xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto]">
            <CampoSelecao id="filtro-conta" rotulo="Conta" value={contaId}
              onChange={(evento) => setContaId(evento.target.value)} vazio="Todas as contas"
              opcoes={(contas.data ?? []).map((conta) => ({ valor: conta.id, rotulo: conta.nome }))} />
            <CampoSelecao id="filtro-tipo" rotulo="Tipo" value={tipo}
              onChange={(evento) => setTipo(FILTRO_TIPO.find(({ valor }) => valor === evento.target.value)?.valor ?? "")}
              vazio="Todos os tipos" opcoes={FILTRO_TIPO} />
            <label htmlFor="ocultar-cancelados" className="flex min-h-11 items-center gap-3 rounded-lg px-2 text-sm font-medium">
              <Checkbox id="ocultar-cancelados" checked={ocultarCancelados} onCheckedChange={(valor) => setOcultarCancelados(valor === true)} />
              Ocultar cancelados
            </label>
          </div>
        </details>
        {(termo || filtrosAtivos > 0) && <p className="text-sm text-muted-foreground" role="status">{visiveis.length} lançamentos encontrados</p>}
      </section>

      <AlertaErro erro={consulta.error ?? contas.error ?? categorias.error ?? faturas.error} />
      {!pronto ? (
        !(consulta.error ?? contas.error ?? categorias.error ?? faturas.error) && <Carregando />
      ) : visiveis.length === 0 ? (
        <Vazio>Nenhum lançamento para os filtros escolhidos.</Vazio>
      ) : (
        <Card className="py-0">
          <CardContent className="px-0">
            <TabelaLancamentos
              key={JSON.stringify([mes, contaId, tipo, ocultarCancelados])}
              lancamentos={visiveis}
              contas={contas.data}
              categorias={categorias.data}
              faturas={faturas.data}
              aoEditar={(alvo) => setFormulario({ alvo })}
            />
          </CardContent>
        </Card>
      )}

      {formulario && contas.data && categorias.data && (
        <FormularioLancamento
          key={formulario.alvo?.id ?? "novo"}
          alvo={formulario.alvo}
          contas={contas.data}
          categorias={categorias.data}
          aoFechar={() => setFormulario(null)}
        />
      )}
    </>
  );
}
