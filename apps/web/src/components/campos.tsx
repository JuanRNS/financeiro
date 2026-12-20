"use client";

import type { ComponentProps, ReactNode } from "react";
import { usePrivacidade } from "@/components/preferencias/preferencias";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";

interface Base {
  id: string;
  rotulo: string;
  erro?: string | undefined;
  dica?: string | undefined;
}

function Envoltorio({ id, rotulo, erro, dica, children }: Base & { children: ReactNode }) {
  return (
    <div className="grid gap-1.5">
      <Label htmlFor={id}>{rotulo}</Label>
      {children}
      {dica && !erro && (
        <p id={`${id}-dica`} className="text-xs text-muted-foreground">
          {dica}
        </p>
      )}
      {erro && (
        <p id={`${id}-erro`} role="alert" className="text-sm font-medium text-destructive">
          {erro}
        </p>
      )}
    </div>
  );
}

function acessibilidade({ id, erro, dica }: Base) {
  const descrito = erro ? `${id}-erro` : dica ? `${id}-dica` : undefined;
  return { id, "aria-invalid": erro ? true : undefined, "aria-describedby": descrito };
}

type PropsTexto = Base & Omit<ComponentProps<typeof Input>, "id">;

export function CampoTexto({ id, rotulo, erro, dica, ...resto }: PropsTexto) {
  const base = { id, rotulo, erro, dica };
  return (
    <Envoltorio {...base}>
      <Input {...resto} {...acessibilidade(base)} />
    </Envoltorio>
  );
}

/** Valor em reais: aceita "120,50", "1.234,56" e "R$ 10". */
export function CampoValor(props: PropsTexto) {
  const oculto = usePrivacidade();
  return <CampoTexto inputMode="decimal" autoComplete="off" placeholder="0,00" {...props} type={oculto ? "password" : props.type} />;
}

export interface Opcao {
  valor: string;
  rotulo: string;
}

type PropsSelecao = Base & Omit<ComponentProps<typeof NativeSelect>, "id"> & { opcoes: Opcao[]; vazio?: string };

export function CampoSelecao({ id, rotulo, erro, dica, opcoes, vazio, ...resto }: PropsSelecao) {
  const base = { id, rotulo, erro, dica };
  return (
    <Envoltorio {...base}>
      <NativeSelect className="w-full" {...resto} {...acessibilidade(base)}>
        {vazio !== undefined && <NativeSelectOption value="">{vazio}</NativeSelectOption>}
        {opcoes.map((opcao) => (
          <NativeSelectOption key={opcao.valor} value={opcao.valor}>
            {opcao.rotulo}
          </NativeSelectOption>
        ))}
      </NativeSelect>
    </Envoltorio>
  );
}
