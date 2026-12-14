"use client";

import { hojeSP, lancamentoAtualizarSchema, lancamentoCriarSchema } from "@financeiro/shared";
import type { TipoTransacao } from "@financeiro/shared";
import { useState } from "react";
import { CampoSelecao, CampoTexto, CampoValor } from "@/components/campos";
import { DialogoFormulario } from "@/components/dialogo-formulario";
import { api } from "@/lib/api";
import { useAcao } from "@/lib/consultas";
import { centavosParaTexto, lerValor } from "@/lib/formatos";
import type { Categoria, Conta, Lancamento } from "@/lib/tipos";
import { errosPorCampo } from "@/lib/validacao";
import type { ErrosDeCampo } from "@/lib/validacao";

const TIPOS: { valor: TipoTransacao; rotulo: string }[] = [
  { valor: "gasto", rotulo: "Gasto" },
  { valor: "receita", rotulo: "Receita" },
  { valor: "transferencia", rotulo: "Transferência" },
];

interface Props {
  /** `null` cria um lançamento à vista; com valor, edita. */
  alvo: Lancamento | null;
  contas: Conta[];
  categorias: Categoria[];
  aoFechar: () => void;
}

function contasPara(tipo: TipoTransacao, contas: Conta[]): Conta[] {
  // Cartão não recebe receita nem transferência: estornos e pagamento de fatura têm fluxo próprio.
  return contas.filter((conta) => conta.ativo && (tipo === "gasto" || conta.tipo !== "cartao"));
}

export function FormularioLancamento({ alvo, contas, categorias, aoFechar }: Props) {
  const [tipo, setTipo] = useState<TipoTransacao>(alvo?.tipo ?? "gasto");
  const [accountId, setAccountId] = useState(alvo?.accountId ?? "");
  const [contaDestinoId, setContaDestinoId] = useState(alvo?.contaDestinoId ?? "");
  const [categoryId, setCategoryId] = useState(alvo?.categoryId ?? "");
  const [descricao, setDescricao] = useState(alvo?.descricao ?? "");
  const [valor, setValor] = useState(alvo ? centavosParaTexto(alvo.valorCentavos) : "");
  const [dataCompra, setDataCompra] = useState(alvo?.dataCompra ?? hojeSP());
  const [erros, setErros] = useState<ErrosDeCampo>({});

  const acao = useAcao((corpo: unknown) => (alvo ? api.atualizar(`transactions/${alvo.id}`, corpo) : api.criar("transactions", corpo)), aoFechar);

  const opcoesContas = contasPara(tipo, contas).map((conta) => ({ valor: conta.id, rotulo: conta.nome }));
  const opcoesCategorias = categorias.filter((c) => c.tipo === tipo).map((c) => ({ valor: c.id, rotulo: c.nome }));

  function enviar() {
    const leitura = lerValor(valor);
    const valorCentavos = leitura.ok ? leitura.centavos : 0;
    const resultado = alvo
      ? lancamentoAtualizarSchema.safeParse({ ...(tipo !== "transferencia" && { categoryId }), valorCentavos, descricao, dataCompra })
      : lancamentoCriarSchema.safeParse(
          tipo === "transferencia"
            ? { tipo, accountId, contaDestinoId, valorCentavos, descricao, dataCompra }
            : { tipo, accountId, categoryId, valorCentavos, descricao, dataCompra },
        );
    const novos = { ...(resultado.success ? {} : errosPorCampo(resultado.error)), ...(!leitura.ok && { valorCentavos: leitura.erro }) };
    setErros(novos);
    if (resultado.success && leitura.ok) acao.mutate(resultado.data);
  }

  return (
    <DialogoFormulario
      titulo={alvo ? "Editar lançamento" : "Novo lançamento"}
      descricao={alvo ? undefined : "Lançamento à vista. Parcelados e recorrentes têm telas próprias."}
      aberto
      aoMudar={(aberto) => !aberto && aoFechar()}
      aoEnviar={enviar}
      enviando={acao.isPending}
      erro={acao.error}
    >
      {!alvo && (
        <fieldset className="grid gap-1.5">
          <legend className="mb-1.5 text-sm leading-none font-medium">Tipo</legend>
          <div className="grid grid-cols-3 gap-1 rounded-lg bg-muted p-1">
            {TIPOS.map((opcao) => (
              <label
                key={opcao.valor}
                className="cursor-pointer rounded-md px-2 py-1.5 text-center text-sm font-medium text-muted-foreground has-checked:bg-card has-checked:text-foreground has-checked:shadow-sm has-focus-visible:ring-3 has-focus-visible:ring-ring/50"
              >
                <input
                  type="radio"
                  name="tipo"
                  value={opcao.valor}
                  checked={tipo === opcao.valor}
                  onChange={() => {
                    setTipo(opcao.valor);
                    setCategoryId("");
                  }}
                  className="sr-only"
                />
                {opcao.rotulo}
              </label>
            ))}
          </div>
        </fieldset>
      )}
      {!alvo && (
        <CampoSelecao
          id="lancamento-conta"
          rotulo={tipo === "transferencia" ? "Conta de origem" : "Conta"}
          value={accountId}
          onChange={(e) => setAccountId(e.target.value)}
          opcoes={opcoesContas}
          vazio="Selecione"
          erro={erros.accountId}
        />
      )}
      {!alvo && tipo === "transferencia" && (
        <CampoSelecao
          id="lancamento-destino"
          rotulo="Conta de destino"
          value={contaDestinoId}
          onChange={(e) => setContaDestinoId(e.target.value)}
          opcoes={opcoesContas}
          vazio="Selecione"
          erro={erros.contaDestinoId}
        />
      )}
      {tipo !== "transferencia" && (
        <CampoSelecao
          id="lancamento-categoria"
          rotulo="Categoria"
          value={categoryId}
          onChange={(e) => setCategoryId(e.target.value)}
          opcoes={opcoesCategorias}
          vazio="Selecione"
          erro={erros.categoryId}
        />
      )}
      <CampoTexto id="lancamento-descricao" rotulo="Descrição" value={descricao} onChange={(e) => setDescricao(e.target.value)} erro={erros.descricao} />
      <div className="grid grid-cols-2 gap-3">
        <CampoValor id="lancamento-valor" rotulo="Valor (R$)" value={valor} onChange={(e) => setValor(e.target.value)} erro={erros.valorCentavos} />
        <CampoTexto id="lancamento-data" rotulo="Data" type="date" value={dataCompra} onChange={(e) => setDataCompra(e.target.value)} erro={erros.dataCompra} />
      </div>
    </DialogoFormulario>
  );
}
