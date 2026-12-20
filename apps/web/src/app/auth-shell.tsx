"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import type { ReactNode } from "react";
import { ControlesPreferencias } from "@/components/preferencias/controles-preferencias";
import { BarraInferior, BarraLateral } from "@/components/layout/navegacao";
import { AdicionarRapido } from "@/components/layout/adicionar-rapido";
import { NotificacoesCompras } from "@/features/compras/notificacoes";
import { api } from "@/lib/api";

export function AuthShell({ children }: { children: ReactNode }) {
  const caminho = usePathname();
  const router = useRouter();
  const [autenticado, setAutenticado] = useState(false);
  const [adicionarAberto, setAdicionarAberto] = useState(false);

  useEffect(() => {
    if (caminho === "/login") return;
    let ativo = true;
    api.obter("auth/me").then(() => {
      if (ativo) setAutenticado(true);
    }).catch(() => {
      if (ativo) { setAutenticado(false); router.replace("/login"); }
    });
    return () => { ativo = false; };
  }, [caminho, router]);

  if (caminho === "/login") return <main id="conteudo" className="min-h-dvh">{children}</main>;
  if (!autenticado) return <div role="status" className="grid min-h-dvh place-items-center text-sm text-muted-foreground">Verificando acesso…</div>;

  return <>
    <a href="#conteudo" className="sr-only z-50 rounded-md bg-primary px-3 py-2 text-primary-foreground focus:not-sr-only focus:fixed focus:top-2 focus:left-2">Pular para o conteúdo</a>
    <BarraLateral />
    <div className="lg:pl-60">
      <header className="flex min-h-14 items-center gap-2 border-b border-border bg-background-secondary px-[max(1rem,env(safe-area-inset-left),env(safe-area-inset-right))] pt-[max(0.5rem,env(safe-area-inset-top))] pb-2 md:px-6 lg:px-8">
        <span className="grid size-8 place-items-center rounded-lg bg-primary text-xs font-bold text-primary-foreground lg:hidden" aria-hidden="true">F</span>
        <span className="font-semibold tracking-tight lg:hidden">Financeiro</span>
        <div className="ml-auto flex items-center justify-end gap-1">
          <ControlesPreferencias />
          <NotificacoesCompras />
        </div>
      </header>
      <main id="conteudo" tabIndex={-1} className="mx-auto grid min-h-[calc(100dvh-3.5rem)] max-w-(--content-max) grid-cols-[minmax(0,1fr)] content-start gap-6 px-[max(1rem,env(safe-area-inset-left),env(safe-area-inset-right))] pt-6 pb-[calc(6rem+env(safe-area-inset-bottom))] md:px-6 md:pt-8 lg:px-8 lg:pb-12">
        {children}
      </main>
    </div>
    <BarraInferior aoAdicionar={() => setAdicionarAberto(true)} />
    {adicionarAberto && <AdicionarRapido aberto aoMudar={(aberto) => {
      setAdicionarAberto(aberto);
      if (!aberto) requestAnimationFrame(() => document.getElementById("adicionar-movimento")?.focus());
    }} />}
  </>;
}
