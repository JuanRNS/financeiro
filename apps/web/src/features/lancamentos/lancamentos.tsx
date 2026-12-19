"use client";

import type { TipoTransacao } from "@financeiro/shared";
import { useQuery } from "@tanstack/react-query";
import { PlusIcon } from "lucide-react";
import { useState } from "react";
import { Cabecalho } from "@/components/cabecalho";
import { CampoSelecao } from "@/components/campos";
import { AlertaErro, Carregando, Vazio } from "@/components/estados";
import { SeletorMes, useMesDaUrl } from "@/components/seletor-mes";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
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

export function Lancamentos() {
  const [mes, mudarMes] = useMesDaUrl();
  const [contaId, setContaId] = useState("");
  const [tipo, setTipo] = useState<TipoTransacao | "">("");
  const [ocultarCancelados, setOcultarCancelados] = useState(false);
  const [formulario, setFormulario] = useState<Formulario>(null);

  const contas = useContas();
  const categorias = useCategorias();
  const faturas = useFaturas();
  const consulta = useQuery({
    queryKey: chaves.lancamentos(mes, contaId),
    queryFn: () => api.obter<Lancamento[]>(`transactions?${new URLSearchParams({ mes, ...(contaId && { accountId: contaId }) })}`),
  });

  const visiveis = (consulta.data ?? []).filter(
    (l) => (tipo === "" || l.tipo === tipo) && !(ocultarCancelados && l.status === "cancelada"),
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

      <div className="grid items-end gap-3 sm:grid-cols-[1fr_1fr_auto]">
        <CampoSelecao
          id="filtro-conta"
          rotulo="Conta"
          value={contaId}
          onChange={(e) => setContaId(e.target.value)}
          vazio="Todas as contas"
          opcoes={(contas.data ?? []).map((c) => ({ valor: c.id, rotulo: c.nome }))}
        />
        <CampoSelecao
          id="filtro-tipo"
          rotulo="Tipo"
          value={tipo}
          onChange={(e) => setTipo(FILTRO_TIPO.find((o) => o.valor === e.target.value)?.valor ?? "")}
          vazio="Todos os tipos"
          opcoes={FILTRO_TIPO}
        />
        <div className="flex h-8 items-center gap-2">
          <Checkbox id="ocultar-cancelados" checked={ocultarCancelados} onCheckedChange={(v) => setOcultarCancelados(v === true)} />
          <Label htmlFor="ocultar-cancelados">Ocultar cancelados</Label>
        </div>
      </div>

      <AlertaErro erro={consulta.error ?? contas.error ?? categorias.error ?? faturas.error} />
      {!pronto ? (
        !(consulta.error ?? faturas.error) && <Carregando />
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
