"use client";

import { EyeIcon, EyeOffIcon, SlidersHorizontalIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { CampoSelecao } from "@/components/campos";
import { usePreferencias } from "./preferencias";

export function ControlesPreferencias() {
  const preferencias = usePreferencias();
  return (
    <div className="flex items-center gap-1">
      <Button type="button" variant="ghost" size="icon" onClick={preferencias.alternarPrivacidade}
        aria-label={preferencias.ocultar ? "Mostrar valores financeiros" : "Ocultar valores financeiros"}
        aria-pressed={preferencias.ocultar} title={preferencias.ocultar ? "Mostrar valores financeiros" : "Ocultar valores financeiros"}>
        {preferencias.ocultar ? <EyeOffIcon aria-hidden="true" className="size-5" /> : <EyeIcon aria-hidden="true" className="size-5" />}
      </Button>
      <Dialog>
        <DialogTrigger asChild>
          <Button type="button" variant="ghost" size="icon" aria-label="Aparência" title="Aparência">
            <SlidersHorizontalIcon aria-hidden="true" className="size-5" />
          </Button>
        </DialogTrigger>
        <DialogContent painel="inferior">
          <DialogTitle>Aparência</DialogTitle>
          <DialogDescription className="sr-only">Preferências de tema e cor de destaque.</DialogDescription>
          <CampoSelecao id="tema-aparencia" rotulo="Tema" value={preferencias.tema}
            onChange={(evento) => preferencias.definirTema(evento.target.value as typeof preferencias.tema)}
            opcoes={[{ valor: "dark", rotulo: "Escuro" }, { valor: "light", rotulo: "Claro" }, { valor: "system", rotulo: "Sistema" }]} />
          <CampoSelecao id="cor-destaque" rotulo="Cor de destaque" value={preferencias.accent}
            onChange={(evento) => preferencias.definirAccent(evento.target.value as typeof preferencias.accent)}
            opcoes={[{ valor: "sky", rotulo: "Azul-céu" }, { valor: "peach", rotulo: "Pêssego" }, { valor: "lime", rotulo: "Verde-lima" }]} />
        </DialogContent>
      </Dialog>
    </div>
  );
}
