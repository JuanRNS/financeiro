"use client";

import { useState } from "react";
import type { ReactNode } from "react";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { AlertaErro } from "./estados";

interface Props {
  gatilho: ReactNode;
  titulo: string;
  descricao: ReactNode;
  rotuloConfirmar: string;
  variante?: "default" | "destructive";
  /** Rejeita com o erro da API, que aparece dentro do diálogo. */
  aoConfirmar: () => Promise<unknown>;
}

export function Confirmar({ gatilho, titulo, descricao, rotuloConfirmar, variante = "destructive", aoConfirmar }: Props) {
  const [aberto, setAberto] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState<unknown>(null);

  async function confirmar() {
    setEnviando(true);
    setErro(null);
    try {
      await aoConfirmar();
      setAberto(false);
    } catch (falha) {
      setErro(falha);
    } finally {
      setEnviando(false);
    }
  }

  return (
    <AlertDialog
      open={aberto}
      onOpenChange={(valor) => {
        setAberto(valor);
        if (!valor) setErro(null);
      }}
    >
      <AlertDialogTrigger asChild>{gatilho}</AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{titulo}</AlertDialogTitle>
          <AlertDialogDescription>{descricao}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertaErro erro={erro} />
        <AlertDialogFooter>
          <AlertDialogCancel disabled={enviando}>Voltar</AlertDialogCancel>
          <Button variant={variante} disabled={enviando} onClick={confirmar}>
            {enviando ? "Aguarde…" : rotuloConfirmar}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
