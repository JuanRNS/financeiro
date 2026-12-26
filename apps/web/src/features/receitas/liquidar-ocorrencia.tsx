"use client";

import { useState } from "react";
import { CheckIcon } from "lucide-react";
import { CampoTexto } from "@/components/campos";
import { DialogoFormulario } from "@/components/dialogo-formulario";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api";
import { useAcao } from "@/lib/consultas";

export interface LiquidarOcorrenciaProps {
  id: string;
  tipo: "receita" | "gasto";
  valorCentavos: number;
  rotulo?: string;
}

/** Formulário compartilhável para liquidar uma ocorrência prevista, total ou parcialmente. */
export function LiquidarOcorrencia({ id, tipo, valorCentavos, rotulo }: LiquidarOcorrenciaProps) {
  const [aberto, setAberto] = useState(false);
  const [data, setData] = useState(() => new Date().toISOString().slice(0, 10));
  const [valor, setValor] = useState((valorCentavos / 100).toFixed(2).replace(".", ","));
  const [quitaRestante, setQuitaRestante] = useState(false);
  const [movimentoId, setMovimentoId] = useState("");
  const acao = useAcao(() => api.criar(`incomes/${id}/liquidar`, {
    data,
    centavos: Math.round(Number(valor.replaceAll(".", "").replace(",", ".")) * 100),
    quitaRestante,
    ...(movimentoId.trim() && { movimentoId: movimentoId.trim() }),
  }), () => setAberto(false));

  return <>
    <Button variant="outline" size="sm" onClick={() => setAberto(true)}><CheckIcon aria-hidden="true" />{rotulo ?? (tipo === "receita" ? "Liquidar" : "Registrar pagamento")}</Button>
    <DialogoFormulario titulo={tipo === "receita" ? "Registrar recebimento" : "Registrar pagamento"}
      descricao="Registre uma liquidação total ou parcial. O valor e a data previstos permanecem preservados."
      aberto={aberto} aoMudar={setAberto} aoEnviar={() => acao.mutate(undefined)} enviando={acao.isPending} erro={acao.error} rotuloEnviar="Registrar liquidação">
      <CampoTexto id={`liquidacao-data-${id}`} rotulo="Data da liquidação" type="date" required value={data} onChange={(e) => setData(e.target.value)} />
      <CampoTexto id={`liquidacao-valor-${id}`} rotulo="Valor recebido/pago (R$)" inputMode="decimal" required value={valor} onChange={(e) => setValor(e.target.value)} />
      <label className="flex items-start gap-3 text-sm"><input type="checkbox" checked={quitaRestante} onChange={(e) => setQuitaRestante(e.target.checked)} />Este valor quita o restante, mesmo que seja diferente do saldo previsto.</label>
      <CampoTexto id={`liquidacao-movimento-${id}`} rotulo="ID do movimento Pluggy (opcional)" value={movimentoId} onChange={(e) => setMovimentoId(e.target.value)} />
    </DialogoFormulario>
  </>;
}
