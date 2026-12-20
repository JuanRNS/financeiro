import { AlertCircleIcon } from "lucide-react";
import type { ReactNode } from "react";
import { mensagemDeErro } from "@/lib/api";

export function AlertaErro({ erro }: { erro: unknown }) {
  if (erro === null || erro === undefined) return null;
  return (
    <div role="alert" className="flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">
      <AlertCircleIcon className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
      <span>{mensagemDeErro(erro)}</span>
    </div>
  );
}

export function Carregando({ rotulo = "Carregando…" }: { rotulo?: string }) {
  return (
    <p role="status" aria-live="polite" className="grid min-h-28 place-items-center rounded-2xl bg-muted/50 px-4 py-8 text-center text-sm text-muted-foreground">
      {rotulo}
    </p>
  );
}

export function Vazio({ children }: { children: ReactNode }) {
  return <div className="grid min-h-32 place-items-center rounded-2xl border border-dashed border-border bg-card px-5 py-8 text-center text-sm text-muted-foreground">{children}</div>;
}

/** Mostra carregando ou erro da consulta; só renderiza o conteúdo quando há dados. */
export function Consulta<T>({ consulta, children }: { consulta: { data: T | undefined; error: unknown; isPending: boolean }; children: (dados: T) => ReactNode }) {
  if (consulta.error) return <AlertaErro erro={consulta.error} />;
  if (consulta.isPending || consulta.data === undefined) return <Carregando />;
  return <>{children(consulta.data)}</>;
}
