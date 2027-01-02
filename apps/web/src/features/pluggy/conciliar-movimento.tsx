"use client";

import type { ConciliacaoPluggyDados, OpcoesConciliacaoPluggy, PendenciaPluggy } from "@financeiro/shared";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { CampoSelecao } from "@/components/campos";
import { DialogoFormulario } from "@/components/dialogo-formulario";
import { Consulta } from "@/components/estados";
import { Dinheiro } from "@/components/valor";
import { api } from "@/lib/api";
import { useAcao, useCategorias } from "@/lib/consultas";
import { formatarData } from "@/lib/formatos";

const ACOES = {
  transferencia: "Transferência entre contas",
  pagamento_cartao: "Pagamento de cartão",
  lancamento: "Registrar lançamento",
  estorno: "Estorno de despesa",
};

export function ConciliarMovimento({ item, aoFechar, aoConfirmar }: {
  item: PendenciaPluggy;
  aoFechar: () => void;
  aoConfirmar: () => void;
}) {
  const [tipo, setTipo] = useState<ConciliacaoPluggyDados["tipo"] | "">("");
  const [categoriaId, setCategoriaId] = useState("");
  const [contraparteId, setContraparteId] = useState("");
  const [erro, setErro] = useState<string>();
  const categorias = useCategorias();
  const caminho = `pluggy/sincronizacao/pendencias/${encodeURIComponent(item.externalId)}`;
  const consulta = useQuery({ queryKey: ["pluggy", "conciliacao", item.externalId], queryFn: () => api.obter<OpcoesConciliacaoPluggy>(`${caminho}/opcoes`) });
  const confirmar = useAcao((dados: ConciliacaoPluggyDados) => api.criar(`${caminho}/confirmar`, dados), aoConfirmar);
  const opcoes = consulta.data;
  const despesaComSinalPositivo = opcoes?.tipoIndividual === "gasto" && (item.centavos ?? 0) > 0;
  const selecionada = opcoes?.contrapartes.find((par) => par.externalId === contraparteId && par.tipo === tipo);
  const tipoCategoria = tipo === "estorno" ? "gasto" : opcoes?.tipoIndividual;
  const categoria = categorias.data?.find((local) => local.id === categoriaId && local.tipo === tipoCategoria);

  function enviar() {
    if ((tipo === "lancamento" || tipo === "estorno") && categoria && opcoes?.tipoIndividual) {
      confirmar.mutate({ tipo, categoriaId });
    } else if ((tipo === "transferencia" || tipo === "pagamento_cartao") && selecionada) {
      confirmar.mutate({ tipo, contraparteId });
    } else {
      setErro(tipo ? "Selecione a categoria ou o movimento correspondente." : "Selecione como quer conciliar.");
    }
  }

  return (
    <DialogoFormulario
      titulo="Conciliar movimento"
      descricao="Confira a conta, o valor e o tipo de lançamento antes de confirmar."
      aberto
      aoMudar={(aberto) => { if (!aberto) aoFechar(); }}
      aoEnviar={enviar}
      enviando={confirmar.isPending}
      erro={confirmar.error ?? (erro ? new Error(erro) : categorias.error)}
      rotuloEnviar="Confirmar conciliação"
    >
      <div className="grid gap-1 rounded-lg bg-muted/50 p-3">
        <p className="font-medium wrap-anywhere">{item.descricao}</p>
        <p className="text-sm text-muted-foreground">
          {item.contaNome}{item.data && ` · ${formatarData(item.data.slice(0, 10))}`} · Final {item.externalId.slice(-8)}
        </p>
        {item.centavos !== null && <Dinheiro centavos={item.centavos} className="text-sm" />}
      </div>
      <Consulta consulta={consulta}>
        {({ tipoIndividual, contrapartes }) => {
          const acoes = [
            ...(tipoIndividual ? [{ valor: "lancamento", rotulo: tipoIndividual === "receita" ? "Registrar como receita" : "Registrar como despesa" }] : []),
            ...(tipoIndividual === "receita" ? [{ valor: "estorno", rotulo: "Registrar estorno de despesa" }] : []),
            ...[...new Set(contrapartes.map((item) => item.tipo))].map((valor) => ({ valor, rotulo: ACOES[valor] })),
          ];
          if (!acoes.length) {
            return <p className="text-sm text-muted-foreground">Nenhuma ação disponível para este movimento. Confira se a conta está ativa e se existe um movimento correspondente.</p>;
          }
          return (
            <>
              <CampoSelecao id="acao-conciliacao" rotulo="Como conciliar" value={tipo} vazio="Selecione uma ação"
                opcoes={acoes} onChange={(evento) => {
                  const valor = evento.target.value;
                  setTipo(valor === "transferencia" || valor === "pagamento_cartao" || valor === "lancamento" || valor === "estorno" ? valor : "");
                  setContraparteId("");
                  setCategoriaId("");
                  setErro(undefined);
                }} />
              {(tipo === "lancamento" || tipo === "estorno") && (
                <>
                  <CampoSelecao id="categoria-conciliacao" rotulo="Categoria" value={categoriaId} vazio="Selecione a categoria"
                    opcoes={(categorias.data ?? []).filter((categoria) => categoria.tipo === tipoCategoria)
                      .map(({ id, nome }) => ({ valor: id, rotulo: nome }))}
                    onChange={(evento) => { setCategoriaId(evento.target.value); setErro(undefined); }} />
                  {contrapartes.length > 0 && (
                    <p className="text-sm text-[var(--warning)]">Há movimentos correspondentes. Confira se esta entrada é uma receita ou despesa antes de confirmar.</p>
                  )}
                  {despesaComSinalPositivo ? (
                    <p className="text-sm text-aviso">
                      O banco enviou o saque com sinal positivo. Ao confirmar, ele entra como despesa.
                      Confira se o gasto correspondente já foi lançado.
                    </p>
                  ) : (
                    <p className="text-sm text-muted-foreground">
                      {tipo === "estorno" ? "O valor reduz os gastos confirmados do mês."
                        : `O valor entra nos totais do mês como ${tipoIndividual === "receita" ? "receita recebida" : "despesa confirmada"}.`}
                    </p>
                  )}
                </>
              )}
              {(tipo === "transferencia" || tipo === "pagamento_cartao") && (
                <>
                  <CampoSelecao id="contraparte-conciliacao" rotulo="Movimento correspondente" value={contraparteId} vazio="Selecione o outro movimento"
                    opcoes={contrapartes.filter((par) => par.tipo === tipo).map((par) => ({
                      valor: par.externalId,
                      rotulo: `${par.data ? formatarData(par.data.slice(0, 10)) + " · " : ""}${par.contaNome} · ${par.descricao} · Final ${par.externalId.slice(-8)}`,
                    }))}
                    onChange={(evento) => { setContraparteId(evento.target.value); setErro(undefined); }} />
                  {selecionada && (
                    <p className="text-sm wrap-anywhere">Correspondência escolhida: <strong>{selecionada.descricao}</strong></p>
                  )}
                  <p className="text-sm text-muted-foreground">
                    {tipo === "pagamento_cartao"
                      ? "O pagamento entra como transferência para o cartão. O status da fatura é mantido."
                      : "As duas pontas entram como uma transferência, fora dos totais de receitas e despesas."}
                  </p>
                </>
              )}
            </>
          );
        }}
      </Consulta>
    </DialogoFormulario>
  );
}
