"use client";

import { hojeSP, parcelamentoCriarSchema } from "@financeiro/shared";
import { useState } from "react";
import { CampoSelecao, CampoTexto, CampoValor } from "@/components/campos";
import { DialogoFormulario } from "@/components/dialogo-formulario";
import { api } from "@/lib/api";
import { useAcao } from "@/lib/consultas";
import { lerValor } from "@/lib/formatos";
import type { Categoria, Conta } from "@/lib/tipos";
import { errosPorCampo } from "@/lib/validacao";
import type { ErrosDeCampo } from "@/lib/validacao";

interface Props {
  contas: Conta[];
  categorias: Categoria[];
  aoFechar: () => void;
}

export function FormularioParcelamento({ contas, categorias, aoFechar }: Props) {
  const [accountId, setAccountId] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [descricao, setDescricao] = useState("");
  const [total, setTotal] = useState("");
  const [qtdParcelas, setQtdParcelas] = useState("");
  const [parcelasPagas, setParcelasPagas] = useState("0");
  const [dataCompra, setDataCompra] = useState(hojeSP());
  const [erros, setErros] = useState<ErrosDeCampo>({});

  const acao = useAcao((corpo: unknown) => api.criar("installments", corpo), aoFechar);

  function enviar() {
    const leitura = lerValor(total);
    const resultado = parcelamentoCriarSchema.safeParse({
      accountId,
      categoryId,
      descricao,
      totalCentavos: leitura.ok ? leitura.centavos : 0,
      qtdParcelas: Number(qtdParcelas),
      parcelasPagas: Number(parcelasPagas || "0"),
      dataCompra,
    });
    const novos = { ...(resultado.success ? {} : errosPorCampo(resultado.error)), ...(!leitura.ok && { totalCentavos: leitura.erro }) };
    setErros(novos);
    if (resultado.success && leitura.ok) acao.mutate(resultado.data);
  }

  return (
    <DialogoFormulario
      titulo="Novo parcelamento"
      descricao="Compra parcelada no cartão. Para compras em andamento, informe quantas parcelas já foram pagas: só as restantes são geradas."
      aberto
      aoMudar={(aberto) => !aberto && aoFechar()}
      aoEnviar={enviar}
      enviando={acao.isPending}
      erro={acao.error}
      rotuloEnviar="Criar parcelamento"
    >
      <CampoSelecao
        id="parcelamento-conta"
        rotulo="Cartão"
        value={accountId}
        onChange={(e) => setAccountId(e.target.value)}
        opcoes={contas.filter((c) => c.ativo && c.tipo === "cartao").map((c) => ({ valor: c.id, rotulo: c.nome }))}
        vazio="Selecione"
        erro={erros.accountId}
      />
      <CampoSelecao
        id="parcelamento-categoria"
        rotulo="Categoria"
        value={categoryId}
        onChange={(e) => setCategoryId(e.target.value)}
        opcoes={categorias.filter((c) => c.tipo === "gasto").map((c) => ({ valor: c.id, rotulo: c.nome }))}
        vazio="Selecione"
        erro={erros.categoryId}
      />
      <CampoTexto id="parcelamento-descricao" rotulo="Descrição" value={descricao} onChange={(e) => setDescricao(e.target.value)} erro={erros.descricao} />
      <div className="grid grid-cols-2 gap-3">
        <CampoValor id="parcelamento-total" rotulo="Valor total (R$)" value={total} onChange={(e) => setTotal(e.target.value)} erro={erros.totalCentavos} />
        <CampoTexto
          id="parcelamento-data"
          rotulo="Data da compra"
          type="date"
          value={dataCompra}
          onChange={(e) => setDataCompra(e.target.value)}
          erro={erros.dataCompra}
        />
        <CampoTexto
          id="parcelamento-qtd"
          rotulo="Parcelas"
          type="number"
          inputMode="numeric"
          min={1}
          max={48}
          value={qtdParcelas}
          onChange={(e) => setQtdParcelas(e.target.value)}
          erro={erros.qtdParcelas}
        />
        <CampoTexto
          id="parcelamento-pagas"
          rotulo="Parcelas já pagas"
          type="number"
          inputMode="numeric"
          min={0}
          value={parcelasPagas}
          onChange={(e) => setParcelasPagas(e.target.value)}
          erro={erros.parcelasPagas}
        />
      </div>
    </DialogoFormulario>
  );
}
