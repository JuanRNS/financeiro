"use client";

import type { FormEvent, ReactNode } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { AlertaErro } from "./estados";

interface Props {
  titulo: string;
  descricao?: string;
  aberto: boolean;
  aoMudar: (aberto: boolean) => void;
  aoEnviar: () => void;
  enviando: boolean;
  erro: unknown;
  rotuloEnviar?: string;
  children: ReactNode;
}

export function DialogoFormulario({ titulo, descricao, aberto, aoMudar, aoEnviar, enviando, erro, rotuloEnviar = "Salvar", children }: Props) {
  function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    aoEnviar();
  }

  return (
    <Dialog open={aberto} onOpenChange={aoMudar}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{titulo}</DialogTitle>
          <DialogDescription className={descricao ? undefined : "sr-only"}>{descricao ?? titulo}</DialogDescription>
        </DialogHeader>
        <form noValidate onSubmit={enviar} className="grid gap-4">
          {children}
          <AlertaErro erro={erro} />
          <DialogFooter>
            <DialogClose asChild>
              <Button type="button" variant="outline">
                Cancelar
              </Button>
            </DialogClose>
            <Button type="submit" disabled={enviando}>
              {enviando ? "Salvando…" : rotuloEnviar}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
