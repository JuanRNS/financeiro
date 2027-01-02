"use client";

import { configuracaoPluggySchema, hojeSP } from "@financeiro/shared";
import type { ConfiguracaoPluggy } from "@financeiro/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import type { FormEvent } from "react";
import { Cabecalho } from "@/components/cabecalho";
import { CampoTexto } from "@/components/campos";
import { AlertaErro, Consulta } from "@/components/estados";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { api } from "@/lib/api";

const caminho = "pluggy/configuracoes";
const chave = ["pluggy", "configuracoes"];
const camposHorarios = [
  { id: "horariosMovimentos", rotulo: "Horários dos movimentos", exemplo: "08:15, 12:15" },
  { id: "horariosFaturas", rotulo: "Horários das faturas importadas", exemplo: "08:00, 10:00" },
] as const;

function separarHorarios(valor: string) {
  return valor.trim() ? valor.split(",").map((horario) => horario.trim()) : [];
}

function Formulario({ configuracao }: { configuracao: ConfiguracaoPluggy }) {
  const cliente = useQueryClient();
  const [edicao, setEdicao] = useState<Partial<Record<keyof ConfiguracaoPluggy, string>>>({});
  const [erros, setErros] = useState<Partial<Record<keyof ConfiguracaoPluggy, string>>>({});
  const [salvo, setSalvo] = useState(false);
  const valores = {
    inicioHistorico: edicao.inicioHistorico ?? configuracao.inicioHistorico ?? "",
    horariosMovimentos: edicao.horariosMovimentos ?? configuracao.horariosMovimentos.join(", "),
    horariosFaturas: edicao.horariosFaturas ?? configuracao.horariosFaturas.join(", "),
  };
  const atualizar = useMutation({
    mutationFn: (dados: ConfiguracaoPluggy) => api.atualizar<ConfiguracaoPluggy>(caminho, dados),
    onSuccess: (dados) => {
      cliente.setQueryData(chave, dados);
      void cliente.invalidateQueries({ queryKey: ["pluggy", "pendencias"] });
      setEdicao({});
      setSalvo(true);
    },
  });

  function editar(campo: keyof ConfiguracaoPluggy, valor: string) {
    setEdicao((anterior) => ({ ...anterior, [campo]: valor }));
    setErros((anteriores) => ({ ...anteriores, [campo]: undefined }));
    setSalvo(false);
    atualizar.reset();
  }

  function salvar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    const resultado = configuracaoPluggySchema.safeParse({
      inicioHistorico: valores.inicioHistorico || null,
      horariosMovimentos: separarHorarios(valores.horariosMovimentos),
      horariosFaturas: separarHorarios(valores.horariosFaturas),
    });
    if (!resultado.success) {
      setErros({
        inicioHistorico: resultado.error.issues.find(({ path }) => path[0] === "inicioHistorico")?.message,
        horariosMovimentos: resultado.error.issues.find(({ path }) => path[0] === "horariosMovimentos")?.message,
        horariosFaturas: resultado.error.issues.find(({ path }) => path[0] === "horariosFaturas")?.message,
      });
      return;
    }
    atualizar.mutate(resultado.data);
  }

  return (
    <Card>
      <CardContent>
        <form className="grid max-w-xl gap-5" onSubmit={salvar}>
          <CampoTexto
            id="inicioHistorico" type="date" rotulo="Data inicial do histórico"
            dica="Inclui os movimentos a partir deste dia. Em branco, pausa a sincronização de movimentos."
            max={hojeSP()} value={valores.inicioHistorico} erro={erros.inicioHistorico}
            onChange={(evento) => editar("inicioHistorico", evento.target.value)} disabled={atualizar.isPending}
          />
          {camposHorarios.map(({ id, rotulo, exemplo }) => (
            <CampoTexto
              key={id} id={id} rotulo={rotulo} value={valores[id]} erro={erros[id]}
              dica={`Separe os horários de Fortaleza por vírgula (${exemplo}). Em branco, pausa esta agenda.`}
              onChange={(evento) => editar(id, evento.target.value)} disabled={atualizar.isPending}
            />
          ))}
          <p className="text-sm text-muted-foreground">As alterações valem para as próximas coletas e preservam os lançamentos e pendências já registrados.</p>
          <AlertaErro erro={atualizar.error} />
          {salvo && <p role="status" className="text-sm">Configurações salvas.</p>}
          <div>
            <Button type="submit" disabled={atualizar.isPending || !Object.keys(edicao).length}>
              {atualizar.isPending ? "Salvando…" : "Salvar configurações"}
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}

export function ConfiguracoesPluggy() {
  const consulta = useQuery({ queryKey: chave, queryFn: () => api.obter<ConfiguracaoPluggy>(caminho) });
  return (
    <div className="grid gap-5">
      <Cabecalho titulo="Configurações da Pluggy" />
      <Consulta consulta={consulta}>
        {(configuracao) => <Formulario configuracao={configuracao} />}
      </Consulta>
    </div>
  );
}
