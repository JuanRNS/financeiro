"use client";

import type { ExtratoCartao } from "@financeiro/shared";
import { useQueries } from "@tanstack/react-query";
import { BellIcon } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { api } from "@/lib/api";
import { useContas } from "@/lib/consultas";
import { formatarData } from "@/lib/formatos";
import { estadoInicial, registrarCompras } from "./notificacoes-dados";
import type { EstadoAvisos, LeituraCartao } from "./notificacoes-dados";

const CHAVE = "financeiro.avisos-compras.v1";

function carregar(): EstadoAvisos {
  try {
    const dados = JSON.parse(localStorage.getItem(CHAVE) ?? "null") as EstadoAvisos | null;
    return dados && typeof dados.conhecidos === "object" && Array.isArray(dados.avisos) ? dados : estadoInicial();
  } catch { return estadoInicial(); }
}

export function NotificacoesCompras() {
  const contas = useContas();
  const cartoes = (contas.data ?? []).filter((conta) => conta.ativo && conta.cartao?.extratoPluggy);
  const consultas = useQueries({ queries: cartoes.map((cartao) => ({
    queryKey: ["extrato-cartao", cartao.id],
    queryFn: () => api.obter<ExtratoCartao>(`accounts/${encodeURIComponent(cartao.id)}/extrato`),
    refetchInterval: 5 * 60_000,
  })) });
  const leituras = JSON.stringify(consultas.flatMap((consulta, indice) => consulta.data && !consulta.error
    ? [{ id: cartoes[indice]!.id, nome: cartoes[indice]!.nome, gastos: consulta.data.gastos }] : []));
  const [estado, setEstado] = useState<EstadoAvisos>(estadoInicial);
  const [iniciado, setIniciado] = useState(false);
  const [aberto, setAberto] = useState(false);

  useEffect(() => { setEstado(carregar()); setIniciado(true); }, []);
  useEffect(() => {
    if (!iniciado) return;
    const cartoesLidos = JSON.parse(leituras) as LeituraCartao[];
    if (cartoesLidos.length === 0) return;
    setEstado((anterior) => {
      const atualizado = registrarCompras(anterior, cartoesLidos);
      try { localStorage.setItem(CHAVE, JSON.stringify(atualizado)); } catch { /* A tela continua funcionando sem armazenamento. */ }
      return atualizado;
    });
  }, [iniciado, leituras]);

  const naoLidas = estado.avisos.filter((aviso) => !aviso.lida).length;
  function marcarLidas() {
    setEstado((anterior) => {
      const atualizado = { ...anterior, avisos: anterior.avisos.map((aviso) => ({ ...aviso, lida: true })) };
      try { localStorage.setItem(CHAVE, JSON.stringify(atualizado)); } catch { /* Sem armazenamento, mantém o estado da sessão. */ }
      return atualizado;
    });
  }
  return <Dialog open={aberto} onOpenChange={setAberto}>
    <DialogTrigger asChild><Button variant="ghost" size="icon" aria-label={naoLidas ? `Notificações, ${naoLidas} não lidas` : "Notificações"} className="relative">
      <BellIcon aria-hidden="true" />{naoLidas > 0 && <span aria-hidden="true" className="absolute right-0.5 top-0.5 grid min-w-4 place-items-center rounded-full bg-primary px-1 text-[10px] leading-4 text-primary-foreground">{naoLidas > 99 ? "99+" : naoLidas}</span>}
    </Button></DialogTrigger>
    <DialogContent>
      <DialogTitle>Notificações</DialogTitle>
      <DialogDescription>Novas compras identificadas enquanto você usa o aplicativo. Os avisos ficam salvos neste navegador.</DialogDescription>
      {estado.avisos.length === 0 ? <p className="py-4 text-sm text-muted-foreground">Nenhuma compra nova por enquanto.</p> : <>
        <Button variant="outline" size="sm" disabled={!naoLidas} onClick={marcarLidas}>Marcar todas como lidas</Button>
        <ul className="max-h-80 divide-y overflow-y-auto">{estado.avisos.map((aviso) => <li key={aviso.id} className="grid gap-1 py-3">
          <div className="flex justify-between gap-2"><span className={aviso.lida ? "font-medium" : "font-semibold"}>{aviso.descricao}</span><span className="shrink-0 tabular-nums">{new Intl.NumberFormat("pt-BR", { style: "currency", currency: aviso.moeda }).format(aviso.valorCentavos / 100)}</span></div>
          <p className="text-xs text-muted-foreground">{aviso.cartao} · {formatarData(aviso.data)}{!aviso.lida && " · Nova"}</p>
        </li>)}</ul>
      </>}
      <Link href="/compras" onClick={() => setAberto(false)} className="text-sm font-medium underline underline-offset-4">Ver todas as compras</Link>
    </DialogContent>
  </Dialog>;
}
