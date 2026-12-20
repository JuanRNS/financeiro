"use client";

import { faturaPagarSchema, hojeSP } from "@financeiro/shared";
import { useState } from "react";
import type { FormEvent } from "react";
import { CampoSelecao, CampoTexto } from "@/components/campos";
import { AlertaErro } from "@/components/estados";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dinheiro } from "@/components/valor";
import { api } from "@/lib/api";
import { useAcao } from "@/lib/consultas";
import type { Conta, FaturaDetalhe } from "@/lib/tipos";
import { errosPorCampo } from "@/lib/validacao";
import type { ErrosDeCampo } from "@/lib/validacao";

export function PagarFatura({ fatura, contas }: { fatura: FaturaDetalhe; contas: Conta[] }) {
  const [contaOrigemId, setContaOrigemId] = useState("");
  const [data, setData] = useState(hojeSP());
  const [erros, setErros] = useState<ErrosDeCampo>({});
  const [confirmando, setConfirmando] = useState(false);
  const pagar = useAcao((corpo: unknown) => api.criar(`invoices/${fatura.id}/pay`, corpo));

  const origens = contas.filter((c) => c.ativo && c.tipo !== "cartao").map((c) => ({ valor: c.id, rotulo: c.nome }));

  function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    const resultado = faturaPagarSchema.safeParse({ contaOrigemId, data });
    setErros(resultado.success ? {} : errosPorCampo(resultado.error));
    if (!resultado.success) return;
    // Pagar a aberta encerra o ciclo: a API recusa compras novas nessa fatura depois.
    if (fatura.status === "aberta" && !confirmando) setConfirmando(true);
    else pagar.mutate(resultado.data);
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Pagar fatura</CardTitle>
        <CardDescription>
          Gera uma transferência de <Dinheiro centavos={fatura.totalCentavos} /> da conta escolhida para o cartão. Com data futura, ela fica prevista até o dia.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form noValidate onSubmit={enviar} className="grid gap-4 sm:grid-cols-[1fr_auto_auto] sm:items-start">
          <CampoSelecao
            id="pagar-origem"
            rotulo="Pagar com"
            value={contaOrigemId}
            onChange={(e) => setContaOrigemId(e.target.value)}
            opcoes={origens}
            vazio="Selecione a conta"
            erro={erros.contaOrigemId}
          />
          <CampoTexto id="pagar-data" rotulo="Data do pagamento" type="date" value={data} onChange={(e) => setData(e.target.value)} erro={erros.data} />
          <Button type="submit" className="sm:mt-5.5" disabled={pagar.isPending || confirmando}>
            {pagar.isPending ? "Pagando…" : "Confirmar pagamento"}
          </Button>
          {confirmando && (
            <div role="alert" className="grid gap-3 rounded-lg border border-destructive/40 p-3 text-sm sm:col-span-3">
              <p>Esta fatura ainda está aberta. Compras novas deste ciclo serão recusadas depois do pagamento. Pagar mesmo assim?</p>
              <div className="flex flex-wrap gap-2">
                <Button type="submit" variant="destructive" disabled={pagar.isPending}>
                  {pagar.isPending ? "Pagando…" : "Pagar mesmo assim"}
                </Button>
                <Button type="button" variant="outline" disabled={pagar.isPending} onClick={() => setConfirmando(false)}>
                  Voltar
                </Button>
              </div>
            </div>
          )}
          <div className="sm:col-span-3">
            <AlertaErro erro={pagar.error} />
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
