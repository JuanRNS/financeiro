"use client";

import { EllipsisIcon } from "lucide-react";
import { useState } from "react";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "@/components/ui/dialog";

export function AcoesRegistro({ nome, children }: {
  nome: string;
  children: (fechar: (depois?: () => void) => void) => ReactNode;
}) {
  const [aberto, setAberto] = useState(false);

  function fechar(depois?: () => void) {
    setAberto(false);
    if (depois) requestAnimationFrame(depois);
  }

  return (
    <Dialog open={aberto} onOpenChange={setAberto}>
      <DialogTrigger asChild>
        <Button type="button" variant="ghost" size="icon" aria-label={`Ações de ${nome}`}>
          <EllipsisIcon className="size-5" aria-hidden="true" />
        </Button>
      </DialogTrigger>
      <DialogContent painel="inferior">
        <DialogTitle className="wrap-anywhere">{nome}</DialogTitle>
        <DialogDescription className="sr-only">Ações disponíveis para este registro.</DialogDescription>
        <div className="grid gap-2">{children(fechar)}</div>
      </DialogContent>
    </Dialog>
  );
}
