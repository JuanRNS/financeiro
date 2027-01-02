"use client";

import type { PendenciaPluggy } from "@financeiro/shared";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Consulta, Vazio } from "@/components/estados";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dinheiro } from "@/components/valor";
import { api } from "@/lib/api";
import { formatarData } from "@/lib/formatos";
import { ConciliarMovimento } from "./conciliar-movimento";

interface Pendencias {
  inicio: string | null;
  temProxima: boolean;
  itens: PendenciaPluggy[];
}

const MOTIVOS: Record<string, string> = {
  dados_incompletos: "Dados incompletos",
  sinal_inconsistente: "Sinal do valor em revisão",
  transferencia_sem_par_unico: "Transferência sem correspondência única",
  natureza_financeira_especial: "Movimentação financeira em revisão",
  natureza_nao_confirmada: "Tipo de movimento em revisão",
  sem_fatura: "Fatura sem identificação no banco",
  possivel_pagamento_de_fatura: "Possível pagamento de fatura",
  pagamento_cartao_sem_origem_confirmada: "Pagamento sem conta de origem confirmada",
  pagamento_cartao_ambiguo: "Pagamento de cartão com mais de uma correspondência",
  pagamento_cartao_valor_divergente: "Pagamento de cartão com valor diferente da fatura",
  pagamento_cartao_entre_instituicoes: "Possível pagamento de cartão feito por outra instituição",
  fatura_sem_datas_confirmadas: "Fatura sem datas confirmadas",
  fatura_sem_quitacao_confirmada: "Quitação da fatura em revisão",
  fatura_local_divergente: "Dados diferentes da fatura local",
  conta_sem_vinculo: "Conta ou cartão sem vínculo no Financeiro",
  lancamento_preexistente: "Já existe um lançamento associado",
};

export function PendenciasSincronizacao() {
  const [aberto, setAberto] = useState(false);
  const [pagina, setPagina] = useState(1);
  const [selecionada, setSelecionada] = useState<PendenciaPluggy | null>(null);
  const [mensagem, setMensagem] = useState<string>();
  const consulta = useQuery({
    queryKey: ["pluggy", "pendencias", pagina],
    queryFn: () => api.obter<Pendencias>(`pluggy/sincronizacao/pendencias?pagina=${pagina}`),
    enabled: aberto,
  });
  return (
    <Card>
      <CardHeader>
        <CardTitle>Pendências da sincronização</CardTitle>
        <CardDescription>Movimentos encontrados no banco que aguardam conciliação para entrar nos totais.</CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4">
        <div>
          <Button variant="outline" aria-expanded={aberto} onClick={() => setAberto(!aberto)}>
            {aberto ? "Fechar pendências" : "Ver pendências"}
          </Button>
        </div>
        {mensagem && <p role="status" className="text-sm">{mensagem}</p>}
        {aberto && (
          <Consulta consulta={consulta}>
            {({ inicio, itens, temProxima }) => (
              <>
                <p className="text-sm text-muted-foreground">
                  {inicio ? `Histórico consultado a partir de ${formatarData(inicio)}.` : "A data inicial da sincronização está em branco."}
                </p>
                {itens.length ? (
                  <ul className="divide-y rounded-xl border">
                    {itens.map((item) => (
                      <li key={item.externalId} className="grid gap-2 p-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
                        <div className="min-w-0 wrap-anywhere text-sm">
                          <p className="font-medium">{item.descricao}</p>
                          <p className="text-muted-foreground">{item.contaNome} · {item.data ? formatarData(item.data.slice(0, 10)) : "Data indisponível"} · Final {item.externalId.slice(-8)}</p>
                          <p className="text-[var(--warning)]">{MOTIVOS[item.motivo] ?? "Movimento em revisão"}</p>
                        </div>
                        <div className="flex flex-wrap items-center justify-between gap-3 sm:justify-end">
                          {item.centavos !== null && <Dinheiro centavos={item.centavos} className="text-right text-sm" />}
                          <Button variant="outline" size="sm" onClick={() => { setMensagem(undefined); setSelecionada(item); }}
                            aria-label={`Conciliar ${item.descricao}`}>Conciliar</Button>
                        </div>
                      </li>
                    ))}
                  </ul>
                ) : <Vazio>Nenhum movimento pendente nesta página.</Vazio>}
                {(pagina > 1 || temProxima) && <div className="flex justify-between gap-2">
                  <Button variant="outline" disabled={pagina === 1} onClick={() => setPagina(pagina - 1)}>Anterior</Button>
                  <Button variant="outline" disabled={!temProxima} onClick={() => setPagina(pagina + 1)}>Próxima</Button>
                </div>}
              </>
            )}
          </Consulta>
        )}
        {selecionada && <ConciliarMovimento key={selecionada.externalId} item={selecionada}
          aoFechar={() => setSelecionada(null)}
          aoConfirmar={() => { setSelecionada(null); setMensagem("Movimento conciliado."); }} />}
      </CardContent>
    </Card>
  );
}
