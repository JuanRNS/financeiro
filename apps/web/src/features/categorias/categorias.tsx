"use client";

import type { TipoCategoria } from "@financeiro/shared";
import { PlusIcon } from "lucide-react";
import { useState } from "react";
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
    <li className="flex items-center gap-3 py-2">
      <span className="size-3 shrink-0 rounded-full ring-1 ring-foreground/10" style={{ background: categoria.cor }} aria-hidden="true" />
      <span className="flex-1 font-medium">{categoria.nome}</span>
      <Button variant="ghost" size="sm" onClick={aoEditar}>
        Editar
      </Button>
      <Confirmar
        gatilho={
          <Button variant="ghost" size="sm" className="text-destructive">
            Excluir
          </Button>
        }
        titulo={`Excluir ${categoria.nome}?`}
        descricao="Só é possível excluir categorias sem lançamentos, parcelamentos ou recorrências."
        rotuloConfirmar="Excluir"
        aoConfirmar={() => excluir.mutateAsync(undefined)}
      />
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
