"use client";

import { useRef, useState } from "react";
import type { FormEvent, ReactNode } from "react";
import {
  AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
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
  const [descartar, setDescartar] = useState(false);
  const formulario = useRef<HTMLFormElement>(null);
  const origem = useRef<HTMLElement | null>(null);
  const inicial = useRef("");
  const enviou = useRef(false);

  function valores() {
    return JSON.stringify(Array.from(formulario.current?.elements ?? []).flatMap((campo) => {
      if (campo instanceof HTMLInputElement) {
        return [[campo.id || campo.name, campo.value, campo.checked]];
      }
      if (campo instanceof HTMLSelectElement || campo instanceof HTMLTextAreaElement) {
        return [[campo.id || campo.name, campo.value]];
      }
      return [];
    }));
  }

  function mudar(abrir: boolean) {
    if (abrir) {
      aoMudar(true);
    } else if (!enviando) {
      if (valores() === inicial.current) aoMudar(false);
      else setDescartar(true);
    }
  }

  function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    if (enviando || enviou.current) return;
    enviou.current = true;
    try {
      aoEnviar();
    } finally {
      queueMicrotask(() => { enviou.current = false; });
    }
  }

  return (
    <Dialog open={aberto} onOpenChange={mudar}>
      <DialogContent
        painel="tela"
        className="sm:max-w-xl"
        onOpenAutoFocus={() => {
          origem.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
          inicial.current = valores();
        }}
        onCloseAutoFocus={(evento) => {
          if (!origem.current?.isConnected || origem.current === document.body) return;
          evento.preventDefault();
          origem.current.focus();
        }}
        onPointerDownOutside={(evento) => evento.preventDefault()}
      >
        <DialogHeader>
          <DialogTitle>{titulo}</DialogTitle>
          <DialogDescription className={descricao ? undefined : "sr-only"}>{descricao ?? titulo}</DialogDescription>
        </DialogHeader>
        <form ref={formulario} noValidate aria-busy={enviando} onSubmit={enviar} className="grid gap-4">
          {children}
          <AlertaErro erro={erro} />
          <DialogFooter>
            <DialogClose asChild>
              <Button type="button" variant="outline" disabled={enviando}>
                Cancelar
              </Button>
            </DialogClose>
            <Button type="submit" disabled={enviando}>
              {enviando ? "Salvando…" : rotuloEnviar}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
      <AlertDialog open={descartar} onOpenChange={setDescartar}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Descartar alterações?</AlertDialogTitle>
            <AlertDialogDescription>Os dados que você alterou serão perdidos.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Continuar editando</AlertDialogCancel>
            <Button variant="destructive" onClick={() => { setDescartar(false); aoMudar(false); }}>Descartar</Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Dialog>
  );
}
