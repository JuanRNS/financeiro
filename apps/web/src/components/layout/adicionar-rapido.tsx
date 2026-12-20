"use client";

import dynamic from "next/dynamic";
import { useState } from "react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { useCategorias, useContas } from "@/lib/consultas";

const FormularioLancamento = dynamic(() => import("@/features/lancamentos/formulario-lancamento").then((modulo) => modulo.FormularioLancamento));
const FormularioRecorrencia = dynamic(() => import("@/features/recorrencias/formulario-recorrencia").then((modulo) => modulo.FormularioRecorrencia));
const FormularioParcelamento = dynamic(() => import("@/features/parcelamentos/formulario-parcelamento").then((modulo) => modulo.FormularioParcelamento));

type Opcao = "lancamento" | "recorrencia" | "parcelamento" | null;

export function AdicionarRapido({ aberto, aoMudar }: { aberto: boolean; aoMudar: (aberto: boolean) => void }) {
  const [opcao, setOpcao] = useState<Opcao>(null);
  const contas = useContas();
  const categorias = useCategorias();
  if (opcao && contas.data && categorias.data) {
    const fechar = () => { setOpcao(null); aoMudar(false); };
    return <>
      {opcao === "lancamento" && <FormularioLancamento key="novo" alvo={null} contas={contas.data} categorias={categorias.data} aoFechar={fechar} />}
      {opcao === "recorrencia" && <FormularioRecorrencia key="nova" alvo={null} contas={contas.data} categorias={categorias.data} aoFechar={fechar} />}
      {opcao === "parcelamento" && <FormularioParcelamento key="novo" contas={contas.data} categorias={categorias.data} aoFechar={fechar} />}
    </>;
  }

  return <Dialog open={aberto} onOpenChange={aoMudar}>
    <DialogContent painel="inferior">
      <DialogTitle>Adicionar</DialogTitle>
      <DialogDescription>Escolha o que deseja registrar.</DialogDescription>
      {opcao && <p role={contas.error || categorias.error ? "alert" : "status"} className="text-sm text-muted-foreground">
        {contas.error || categorias.error ? "Não foi possível carregar os dados necessários. Feche e tente novamente." : "Carregando contas e categorias…"}
      </p>}
      <div className="grid gap-2">
        {([
          ["lancamento", "Novo lançamento"],
          ["recorrencia", "Nova recorrência"],
          ["parcelamento", "Novo parcelamento"],
        ] as const).map(([valor, rotulo]) => <button key={valor} type="button" onClick={() => setOpcao(valor)}
          className="flex min-h-12 items-center rounded-xl px-3 text-left font-medium hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring">
          {rotulo}
        </button>)}
      </div>
    </DialogContent>
  </Dialog>;
}
