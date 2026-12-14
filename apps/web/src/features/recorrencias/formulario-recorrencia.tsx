"use client";

import { hojeSP, recorrenciaAtualizarSchema, recorrenciaCriarSchema } from "@financeiro/shared";
import { useState } from "react";
import { CampoSelecao, CampoTexto, CampoValor } from "@/components/campos";
import { DialogoFormulario } from "@/components/dialogo-formulario";
import { api } from "@/lib/api";
import { useAcao } from "@/lib/consultas";
import { centavosParaTexto, lerValor } from "@/lib/formatos";
import type { Categoria, Conta, Recorrencia } from "@/lib/tipos";
import { errosPorCampo } from "@/lib/validacao";
import type { ErrosDeCampo } from "@/lib/validacao";
import { camposAlterados } from "./alteracoes";

interface Props {
  alvo: Recorrencia | null;
  contas: Conta[];
  categorias: Categoria[];
  aoFechar: () => void;
}

export function FormularioRecorrencia({ alvo, contas, categorias, aoFechar }: Props) {
  const [accountId, setAccountId] = useState(alvo?.accountId ?? "");
  const [categoryId, setCategoryId] = useState(alvo?.categoryId ?? "");
  const [descricao, setDescricao] = useState(alvo?.descricao ?? "");
  const [valor, setValor] = useState(alvo ? centavosParaTexto(alvo.valorCentavos) : "");
  const [dia, setDia] = useState(String(alvo?.diaDoMes ?? ""));
  const [intervaloMeses, setIntervaloMeses] = useState(alvo?.intervaloMeses === 2 ? 2 : 1);
  const [inicio, setInicio] = useState(alvo?.inicio ?? hojeSP());
  const [fim, setFim] = useState(alvo?.fim ?? "");
  const [erros, setErros] = useState<ErrosDeCampo>({});

  const acao = useAcao((corpo: unknown) => (alvo ? api.atualizar(`recurrences/${alvo.id}`, corpo) : api.criar("recurrences", corpo)), aoFechar);

  const tipo = alvo?.tipo ?? categorias.find((c) => c.id === categoryId)?.tipo;
  // Na edição a categoria só pode trocar por outra do mesmo tipo; cartão não recebe receita.
  const opcoesCategorias = categorias
    .filter((c) => !alvo || c.tipo === alvo.tipo)
    .map((c) => ({ valor: c.id, rotulo: alvo ? c.nome : `${c.nome} (${c.tipo})` }));
  const opcoesContas = contas.filter((c) => c.ativo && !(tipo === "receita" && c.tipo === "cartao")).map((c) => ({ valor: c.id, rotulo: c.nome }));

  function enviar() {
    const leitura = lerValor(valor);
    const valorCentavos = leitura.ok ? leitura.centavos : 0;
    const diaDoMes = Number(dia);
    const alteracoes = alvo && camposAlterados(alvo, { categoryId, descricao, valorCentavos, diaDoMes, intervaloMeses, fim: fim === "" ? null : fim });
    if (alteracoes && Object.keys(alteracoes).length === 0) {
      aoFechar();
      return;
    }
    const resultado = alteracoes
      ? recorrenciaAtualizarSchema.safeParse(alteracoes)
      : recorrenciaCriarSchema.safeParse({ accountId, categoryId, descricao, valorCentavos, diaDoMes, intervaloMeses, inicio, ...(fim !== "" && { fim }) });
    const novos = { ...(resultado.success ? {} : errosPorCampo(resultado.error)), ...(!leitura.ok && { valorCentavos: leitura.erro }) };
    setErros(novos);
    if (resultado.success && leitura.ok) acao.mutate(resultado.data);
  }

  return (
    <DialogoFormulario
      titulo={alvo ? "Editar recorrência" : "Nova recorrência"}
      descricao={alvo ? "Alterar o calendário refaz as ocorrências previstas a partir de hoje." : undefined}
      aberto
      aoMudar={(aberto) => !aberto && aoFechar()}
      aoEnviar={enviar}
      enviando={acao.isPending}
      erro={acao.error}
    >
      <CampoSelecao
        id="recorrencia-categoria"
        rotulo="Categoria"
        value={categoryId}
        onChange={(e) => setCategoryId(e.target.value)}
        opcoes={opcoesCategorias}
        vazio="Selecione"
        erro={erros.categoryId}
      />
      {!alvo && (
        <CampoSelecao
          id="recorrencia-conta"
          rotulo="Conta"
          value={accountId}
          onChange={(e) => setAccountId(e.target.value)}
          opcoes={opcoesContas}
          vazio="Selecione"
          erro={erros.accountId}
        />
      )}
      <CampoTexto id="recorrencia-descricao" rotulo="Descrição" value={descricao} onChange={(e) => setDescricao(e.target.value)} erro={erros.descricao} />
      <div className="grid grid-cols-2 gap-3">
        <CampoValor id="recorrencia-valor" rotulo="Valor (R$)" value={valor} onChange={(e) => setValor(e.target.value)} erro={erros.valorCentavos} />
        <CampoTexto
          id="recorrencia-dia"
          rotulo="Dia do mês"
          type="number"
          inputMode="numeric"
          min={1}
          max={31}
          value={dia}
          onChange={(e) => setDia(e.target.value)}
          erro={erros.diaDoMes}
        />
        <CampoSelecao id="recorrencia-frequencia" rotulo="Frequência" value={intervaloMeses}
          onChange={(e) => setIntervaloMeses(e.target.value === "2" ? 2 : 1)}
          opcoes={[{ valor: "1", rotulo: "Todo mês" }, { valor: "2", rotulo: "A cada dois meses" }]} />
        {!alvo && (
          <CampoTexto id="recorrencia-inicio" rotulo="Início" type="date" value={inicio} onChange={(e) => setInicio(e.target.value)} erro={erros.inicio} />
        )}
        <CampoTexto
          id="recorrencia-fim"
          rotulo="Fim (opcional)"
          type="date"
          value={fim}
          onChange={(e) => setFim(e.target.value)}
          erro={erros.fim}
        />
      </div>
    </DialogoFormulario>
  );
}
