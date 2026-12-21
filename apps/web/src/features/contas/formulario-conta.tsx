"use client";

import { contaAtualizarSchema, contaCriarSchema } from "@financeiro/shared";
import type { TipoConta } from "@financeiro/shared";
import { useState } from "react";
import { CampoSelecao, CampoTexto, CampoValor } from "@/components/campos";
import { DialogoFormulario } from "@/components/dialogo-formulario";
import { api } from "@/lib/api";
import { useAcao } from "@/lib/consultas";
import { centavosParaTexto, lerSaldo } from "@/lib/formatos";
import type { Conta } from "@/lib/tipos";
import { errosPorCampo } from "@/lib/validacao";
import type { ErrosDeCampo } from "@/lib/validacao";

export const ROTULO_TIPO_CONTA: Record<TipoConta, string> = {
  corrente: "Conta corrente",
  cartao: "Cartão de crédito",
  dinheiro: "Dinheiro",
  vr_va: "VR/VA",
};

const OPCOES_TIPO = Object.entries(ROTULO_TIPO_CONTA).map(([valor, rotulo]) => ({ valor, rotulo }));

function ehTipoConta(valor: string): valor is TipoConta {
  return valor in ROTULO_TIPO_CONTA;
}

export function FormularioConta({ alvo, aoFechar }: { alvo: Conta | null; aoFechar: () => void }) {
  const [nome, setNome] = useState(alvo?.nome ?? "");
  const [tipo, setTipo] = useState<TipoConta>(alvo?.tipo ?? "corrente");
  const [saldo, setSaldo] = useState(alvo && alvo.tipo !== "cartao" ? centavosParaTexto(alvo.saldoInicialCentavos) : "");
  const [fechamento, setFechamento] = useState(String(alvo?.cartao?.diaFechamento ?? ""));
  const [vencimento, setVencimento] = useState(String(alvo?.cartao?.diaVencimento ?? ""));
  const [limiteFlexivel, setLimiteFlexivel] = useState(alvo?.cartao?.limiteCentavos === null);
  const [limite, setLimite] = useState(alvo?.cartao?.limiteCentavos == null ? "" : centavosParaTexto(alvo.cartao.limiteCentavos));
  const [erros, setErros] = useState<ErrosDeCampo>({});

  const acao = useAcao((corpo: unknown) => (alvo ? api.atualizar(`accounts/${alvo.id}`, corpo) : api.criar("accounts", corpo)), aoFechar);
  const cartao = tipo === "cartao";
  const saldoEditavel = !cartao && alvo?.saldoOrigem !== "pluggy";

  function enviar() {
    const leituraLimite = limite.trim() ? lerSaldo(limite) : { ok: false as const, erro: "informe o limite" };
    const leituraSaldo = lerSaldo(saldo);
    const dadosCartao = {
      diaFechamento: Number(fechamento),
      diaVencimento: Number(vencimento),
      limiteCentavos: limiteFlexivel ? null : leituraLimite.ok ? leituraLimite.centavos : 0,
    };
    const saldoInicialCentavos = cartao || !leituraSaldo.ok ? 0 : leituraSaldo.centavos;
    const resultado = alvo
      ? contaAtualizarSchema.safeParse({ nome, ...(cartao && { cartao: dadosCartao }), ...(saldoEditavel && { saldoInicialCentavos }) })
      : contaCriarSchema.safeParse({ nome, tipo, saldoInicialCentavos, ...(cartao && { cartao: dadosCartao }) });
    const novos: ErrosDeCampo = {
      ...(resultado.success ? {} : errosPorCampo(resultado.error)),
      ...(cartao && !limiteFlexivel && !leituraLimite.ok && { "cartao.limiteCentavos": leituraLimite.erro }),
      ...(saldoEditavel && !leituraSaldo.ok && { saldoInicialCentavos: leituraSaldo.erro }),
    };
    setErros(novos);
    if (resultado.success && Object.keys(novos).length === 0) acao.mutate(resultado.data);
  }

  return (
    <DialogoFormulario
      titulo={alvo ? `Editar ${alvo.nome}` : "Nova conta"}
      aberto
      aoMudar={(aberto) => !aberto && aoFechar()}
      aoEnviar={enviar}
      enviando={acao.isPending}
      erro={acao.error}
    >
      <CampoTexto id="conta-nome" rotulo="Nome" value={nome} onChange={(e) => setNome(e.target.value)} erro={erros.nome} />
      {!alvo && (
        <CampoSelecao
          id="conta-tipo"
          rotulo="Tipo"
          value={tipo}
          onChange={(e) => ehTipoConta(e.target.value) && setTipo(e.target.value)}
          opcoes={OPCOES_TIPO}
          erro={erros.tipo}
        />
      )}
      {saldoEditavel && (
        <CampoValor
          id="conta-saldo"
          rotulo="Saldo inicial (R$)"
          dica={alvo ? "Muda o saldo atual pela diferença. Vazio vale 0; use o sinal de menos para negativo." : "Opcional. Use o sinal de menos para saldo negativo."}
          value={saldo}
          onChange={(e) => setSaldo(e.target.value)}
          erro={erros.saldoInicialCentavos}
        />
      )}
      {cartao && (
        <>
          <div className="grid grid-cols-2 gap-3">
            <CampoTexto
              id="conta-fechamento"
              rotulo="Dia do fechamento"
              type="number"
              min={1}
              max={31}
              inputMode="numeric"
              value={fechamento}
              onChange={(e) => setFechamento(e.target.value)}
              erro={erros["cartao.diaFechamento"]}
            />
            <CampoTexto
              id="conta-vencimento"
              rotulo="Dia do vencimento"
              type="number"
              min={1}
              max={31}
              inputMode="numeric"
              value={vencimento}
              onChange={(e) => setVencimento(e.target.value)}
              erro={erros["cartao.diaVencimento"]}
            />
          </div>
          <CampoSelecao
            id="conta-tipo-limite"
            rotulo="Tipo de limite"
            value={limiteFlexivel ? "flexivel" : "fixo"}
            onChange={(evento) => setLimiteFlexivel(evento.target.value === "flexivel")}
            opcoes={[{ valor: "fixo", rotulo: "Fixo" }, { valor: "flexivel", rotulo: "Sem limite fixo" }]}
          />
          {!limiteFlexivel && (
            <CampoValor id="conta-limite" rotulo="Limite (R$)" value={limite} onChange={(e) => setLimite(e.target.value)} erro={erros["cartao.limiteCentavos"]} />
          )}
        </>
      )}
    </DialogoFormulario>
  );
}
