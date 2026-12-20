"use client";

import { categoriaAtualizarSchema, categoriaCriarSchema } from "@financeiro/shared";
import type { TipoCategoria } from "@financeiro/shared";
import { useState } from "react";
import { CampoSelecao, CampoTexto } from "@/components/campos";
import { DialogoFormulario } from "@/components/dialogo-formulario";
import { api } from "@/lib/api";
import { useAcao } from "@/lib/consultas";
import type { Categoria } from "@/lib/tipos";
import { errosPorCampo } from "@/lib/validacao";
import type { ErrosDeCampo } from "@/lib/validacao";

const OPCOES_TIPO: { valor: TipoCategoria; rotulo: string }[] = [
  { valor: "gasto", rotulo: "Gasto" },
  { valor: "receita", rotulo: "Receita" },
];
const COR_PADRAO = "#6b7280";

export function FormularioCategoria({ alvo, aoFechar }: { alvo: Categoria | null; aoFechar: () => void }) {
  const [nome, setNome] = useState(alvo?.nome ?? "");
  const [tipo, setTipo] = useState<TipoCategoria>(alvo?.tipo ?? "gasto");
  const [cor, setCor] = useState(alvo?.cor ?? COR_PADRAO);
  const [erros, setErros] = useState<ErrosDeCampo>({});

  const acao = useAcao((corpo: unknown) => (alvo ? api.atualizar(`categories/${alvo.id}`, corpo) : api.criar("categories", corpo)), aoFechar);

  function enviar() {
    const resultado = alvo ? categoriaAtualizarSchema.safeParse({ nome, cor }) : categoriaCriarSchema.safeParse({ nome, tipo, cor });
    setErros(resultado.success ? {} : errosPorCampo(resultado.error));
    if (resultado.success) acao.mutate(resultado.data);
  }

  return (
    <DialogoFormulario
      titulo={alvo ? `Editar ${alvo.nome}` : "Nova categoria"}
      aberto
      aoMudar={(aberto) => !aberto && aoFechar()}
      aoEnviar={enviar}
      enviando={acao.isPending}
      erro={acao.error}
    >
      <CampoTexto id="categoria-nome" rotulo="Nome" value={nome} onChange={(e) => setNome(e.target.value)} erro={erros.nome} />
      {!alvo && (
        <CampoSelecao
          id="categoria-tipo"
          rotulo="Tipo"
          value={tipo}
          onChange={(e) => setTipo(OPCOES_TIPO.find((o) => o.valor === e.target.value)?.valor ?? "gasto")}
          opcoes={OPCOES_TIPO}
          erro={erros.tipo}
        />
      )}
      <div className="grid gap-2">
        <label htmlFor="categoria-cor" className="text-sm font-medium">Cor da categoria</label>
        <div className="flex flex-wrap items-center gap-3">
          <input id="categoria-cor" type="color" className="size-11 rounded-lg border border-input bg-background p-1 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring" value={cor} onChange={(e) => setCor(e.target.value)} aria-invalid={Boolean(erros.cor)} aria-describedby={erros.cor ? "categoria-cor-erro" : undefined} />
          <output htmlFor="categoria-cor" className="font-mono text-sm text-muted-foreground">{cor.toUpperCase()}</output>
        </div>
        {erros.cor && <p id="categoria-cor-erro" role="alert" className="text-sm text-destructive">{erros.cor}</p>}
      </div>
    </DialogoFormulario>
  );
}
