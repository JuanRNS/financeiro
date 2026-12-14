"use client";

import { contratoCreditoSchema, tiposContratoCredito } from "@financeiro/shared";
import type { ContratoCredito, ContratoCreditoDados } from "@financeiro/shared";
import { useState } from "react";
import { CampoSelecao, CampoTexto, CampoValor } from "@/components/campos";
import { DialogoFormulario } from "@/components/dialogo-formulario";
import { api } from "@/lib/api";
import { useAcao } from "@/lib/consultas";
import { centavosParaTexto, lerSaldo } from "@/lib/formatos";
import { errosPorCampo } from "@/lib/validacao";
import type { ErrosDeCampo } from "@/lib/validacao";

export const ROTULOS_CONTRATOS = {
  emprestimo: "Empréstimo",
  financiamento: "Financiamento",
  outro: "Outro crédito",
} satisfies Record<ContratoCreditoDados["tipo"], string>;

const VALORES = [
  { campo: "valorContratadoCentavos", rotulo: "Valor contratado" },
  { campo: "saldoDevedorCentavos", rotulo: "Saldo devedor" },
  { campo: "proximaParcelaCentavos", rotulo: "Valor da próxima parcela" },
] as const;

const DATAS = [
  { campo: "dataContrato", rotulo: "Data do contrato" },
  { campo: "dataVencimento", rotulo: "Vencimento final" },
  { campo: "dataQuitacao", rotulo: "Data da quitação" },
] as const;

export function FormularioContrato({ alvo, fechar }: { alvo: ContratoCredito | null; fechar: () => void }) {
  const [dados, setDados] = useState({
    instituicao: alvo?.instituicao ?? "",
    descricao: alvo?.descricao ?? "",
    tipo: alvo?.tipo ?? "emprestimo",
    ...Object.fromEntries(DATAS.map(({ campo }) => [campo, alvo?.[campo] ?? ""])),
    ...Object.fromEntries(VALORES.map(({ campo }) => {
      const valor = alvo?.[campo];
      return [campo, valor == null ? "" : centavosParaTexto(valor)];
    })),
  } as Record<keyof ContratoCreditoDados, string>);
  const [erros, setErros] = useState<ErrosDeCampo>({});
  const acao = useAcao((contrato: ContratoCreditoDados) => alvo
    ? api.atualizar(`loans/${alvo.id}`, contrato)
    : api.criar("loans", contrato), fechar);

  function alterar(campo: keyof ContratoCreditoDados, valor: string) {
    setDados((atuais) => ({ ...atuais, [campo]: valor }));
  }

  function salvar() {
    const valores = {} as Partial<Record<(typeof VALORES)[number]["campo"], number | null>>;
    const errosValor: ErrosDeCampo = {};
    for (const { campo } of VALORES) {
      const valor = dados[campo];
      if (!valor.trim()) {
        valores[campo] = null;
        continue;
      }
      const leitura = lerSaldo(valor);
      if (leitura.ok) valores[campo] = leitura.centavos;
      else errosValor[campo] = leitura.erro;
    }
    const resultado = contratoCreditoSchema.safeParse({
      instituicao: dados.instituicao, descricao: dados.descricao, tipo: dados.tipo,
      ...valores,
      ...Object.fromEntries(DATAS.map(({ campo }) => [campo, dados[campo] || null])),
    });
    setErros({ ...(resultado.success ? {} : errosPorCampo(resultado.error)), ...errosValor });
    if (resultado.success && Object.keys(errosValor).length === 0) acao.mutate(resultado.data);
  }

  return (
    <DialogoFormulario
      titulo={alvo ? "Editar contrato" : "Novo contrato"}
      aberto aoMudar={(aberto) => !aberto && fechar()} aoEnviar={salvar} enviando={acao.isPending} erro={acao.error}
    >
      <CampoTexto id="contrato-instituicao" rotulo="Instituição" placeholder="Ex. Banco do Brasil"
        value={dados.instituicao} onChange={(evento) => alterar("instituicao", evento.target.value)} erro={erros.instituicao} />
      <CampoTexto id="contrato-descricao" rotulo="Descrição"
        value={dados.descricao} onChange={(evento) => alterar("descricao", evento.target.value)} erro={erros.descricao} />
      <CampoSelecao id="contrato-tipo" rotulo="Tipo" value={dados.tipo} onChange={(evento) => alterar("tipo", evento.target.value)}
        opcoes={tiposContratoCredito.map((valor) => ({ valor, rotulo: ROTULOS_CONTRATOS[valor] }))} />
      <div className="grid gap-3 sm:grid-cols-2">
        {VALORES.map(({ campo, rotulo }) => (
          <CampoValor key={campo} id={`contrato-${campo}`} rotulo={`${rotulo} (R$)`} value={dados[campo]}
            onChange={(evento) => alterar(campo, evento.target.value)} erro={erros[campo]} />
        ))}
        {DATAS.map(({ campo, rotulo }) => (
          <CampoTexto key={campo} id={`contrato-${campo}`} rotulo={rotulo} type="date" value={dados[campo]}
            onChange={(evento) => alterar(campo, evento.target.value)} erro={erros[campo]} />
        ))}
      </div>
    </DialogoFormulario>
  );
}
