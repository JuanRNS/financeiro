"use client";

import type { TipoCategoria } from "@financeiro/shared";
import { PlusIcon } from "lucide-react";
import { useState } from "react";
import { AcoesRegistro } from "@/components/acoes-registro";
import { Cabecalho } from "@/components/cabecalho";
import { Confirmar } from "@/components/confirmar";
import { Consulta, Vazio } from "@/components/estados";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { api } from "@/lib/api";
import { useAcao, useCategorias } from "@/lib/consultas";
import type { Categoria } from "@/lib/tipos";
import { FormularioCategoria } from "./formulario-categoria";

const GRUPOS: { tipo: TipoCategoria; titulo: string }[] = [
  { tipo: "gasto", titulo: "Categorias de gasto" },
  { tipo: "receita", titulo: "Categorias de receita" },
];

function Linha({ categoria, aoEditar }: { categoria: Categoria; aoEditar: () => void }) {
  const excluir = useAcao(() => api.excluir(`categories/${categoria.id}`));
  return (
    <li className="flex flex-wrap items-center gap-2 py-2 sm:gap-3">
      <span className="size-3 shrink-0 rounded-full ring-1 ring-foreground/10" style={{ background: categoria.cor }} aria-hidden="true" />
      <span className="min-w-0 flex-1 font-medium wrap-anywhere">{categoria.nome}</span>
      <AcoesRegistro nome={categoria.nome}>
        {(fechar) => <>
          <Button variant="outline" onClick={() => fechar(aoEditar)}>Editar categoria</Button>
          <Confirmar
            gatilho={<Button variant="destructive">Excluir categoria</Button>}
            titulo={`Excluir ${categoria.nome}?`}
            descricao="Só é possível excluir categorias sem lançamentos, parcelamentos ou recorrências."
            rotuloConfirmar="Excluir"
            aoConfirmar={async () => { await excluir.mutateAsync(undefined); fechar(); }}
          />
        </>}
      </AcoesRegistro>
    </li>
  );
}

export function Categorias() {
  const consulta = useCategorias();
  const [formulario, setFormulario] = useState<{ alvo: Categoria | null } | null>(null);

  return (
    <>
      <Cabecalho titulo="Categorias">
        <Button onClick={() => setFormulario({ alvo: null })}>
          <PlusIcon aria-hidden="true" />
          Nova categoria
        </Button>
      </Cabecalho>
      <Consulta consulta={consulta}>
        {(categorias) => (
          <div className="grid gap-6 md:grid-cols-2">
            {GRUPOS.map(({ tipo, titulo }) => {
              const doGrupo = categorias.filter((c) => c.tipo === tipo);
              return (
                <Card key={tipo}>
                  <CardHeader>
                    <CardTitle>{titulo}</CardTitle>
                  </CardHeader>
                  <CardContent>
                    {doGrupo.length === 0 ? (
                      <Vazio>Nenhuma categoria.</Vazio>
                    ) : (
                      <ul className="divide-y">
                        {doGrupo.map((categoria) => (
                          <Linha key={categoria.id} categoria={categoria} aoEditar={() => setFormulario({ alvo: categoria })} />
                        ))}
                      </ul>
                    )}
                  </CardContent>
                </Card>
              );
            })}
          </div>
        )}
      </Consulta>
      {formulario && <FormularioCategoria key={formulario.alvo?.id ?? "nova"} alvo={formulario.alvo} aoFechar={() => setFormulario(null)} />}
    </>
  );
}
