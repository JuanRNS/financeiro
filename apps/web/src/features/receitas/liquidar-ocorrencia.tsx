"use client";

import { useQuery } from "@tanstack/react-query";
import { formatarCentavos, hojeSP } from "@financeiro/shared";
import { CheckIcon } from "lucide-react";
import { useState } from "react";
import { CampoSelecao, CampoTexto } from "@/components/campos";
import { DialogoFormulario } from "@/components/dialogo-formulario";
import { usePrivacidade } from "@/components/preferencias/preferencias";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api";
import { useAcao } from "@/lib/consultas";
import { centavosParaTexto, formatarData, lerValor } from "@/lib/formatos";

interface OpcoesLiquidacao {
  restanteCentavos: number;
  movimentos: { id: string; descricao: string; dataCompra: string; valorCentavos: number }[];
}

interface Props {
  id: string;
  tipo: "receita" | "gasto";
  rotulo?: string;
}

export function LiquidarOcorrencia({ id, tipo, rotulo }: Props) {
  const [aberto, setAberto] = useState(false);
  const [data, setData] = useState(hojeSP);
  const [valor, setValor] = useState("");
  const [erroValor, setErroValor] = useState<string>();
  const [quitaRestante, setQuitaRestante] = useState(false);
  const [movimentoId, setMovimentoId] = useState("");
  const privado = usePrivacidade();
  const caminho = `incomes/${id}/liquidar`;
  const opcoes = useQuery({
    queryKey: ["liquidacao", id],
    queryFn: () => api.obter<OpcoesLiquidacao>(caminho),
    enabled: aberto,
  });
  const restante = opcoes.data?.restanteCentavos;
  const movimento = opcoes.data?.movimentos.find((m) => m.id === movimentoId);
  const acao = useAcao((corpo: unknown) => api.criar(caminho, corpo), () => setAberto(false));

  function abrir() {
    setData(hojeSP());
    setValor("");
    setErroValor(undefined);
    setQuitaRestante(false);
    setMovimentoId("");
    acao.reset();
    setAberto(true);
  }

  function enviar() {
    const leitura = lerValor(valor || (restante !== undefined ? centavosParaTexto(restante) : ""));
    if (!movimento && !leitura.ok) {
      setErroValor(leitura.erro);
      return;
    }
    acao.mutate(movimento
      ? { data: movimento.dataCompra, centavos: movimento.valorCentavos, quitaRestante, movimentoId }
      : { data, centavos: leitura.ok ? leitura.centavos : 0, quitaRestante });
  }

  const opcoesMovimento = (opcoes.data?.movimentos ?? []).map((m) => ({
    valor: m.id,
    rotulo: [formatarData(m.dataCompra), m.descricao, privado ? undefined : formatarCentavos(m.valorCentavos)]
      .filter(Boolean).join(" · "),
  }));

  return (
    <>
      <Button variant="outline" size="sm" onClick={abrir}>
        <CheckIcon aria-hidden="true" />{rotulo ?? (tipo === "receita" ? "Registrar recebimento" : "Registrar pagamento")}
      </Button>
      <DialogoFormulario
        titulo={tipo === "receita" ? "Registrar recebimento" : "Registrar pagamento"}
        descricao="Vincule um movimento do extrato ou informe os dados da liquidação. A previsão mantém a data original."
        aberto={aberto} aoMudar={setAberto} aoEnviar={enviar} enviando={acao.isPending}
        erro={acao.error ?? opcoes.error} rotuloEnviar="Registrar liquidação"
      >
        {opcoesMovimento.length > 0 && (
          <CampoSelecao id={`liquidacao-movimento-${id}`} rotulo="Movimento no extrato"
            value={movimentoId} onChange={(e) => setMovimentoId(e.target.value)}
            vazio="Informar manualmente" opcoes={opcoesMovimento} />
        )}
        <CampoTexto id={`liquidacao-data-${id}`} rotulo="Data da liquidação" type="date" max={hojeSP()}
          value={movimento?.dataCompra ?? data} onChange={(e) => setData(e.target.value)} disabled={!!movimento} />
        <CampoTexto id={`liquidacao-valor-${id}`} rotulo="Valor pago ou recebido em reais" inputMode="decimal"
          value={movimento ? privado ? "" : centavosParaTexto(movimento.valorCentavos) : valor}
          disabled={!!movimento}
          placeholder={!privado && restante !== undefined ? centavosParaTexto(restante) : undefined}
          onChange={(e) => { setValor(e.target.value); setErroValor(undefined); }} erro={erroValor} />
        <label className="flex items-start gap-3 text-sm">
          <input type="checkbox" checked={quitaRestante} onChange={(e) => setQuitaRestante(e.target.checked)} />
          Este valor quita o restante, mesmo que seja diferente do previsto.
        </label>
      </DialogoFormulario>
    </>
  );
}
