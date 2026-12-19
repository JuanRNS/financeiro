"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import type { ReactNode } from "react";
import { BarraInferior, BarraLateral } from "@/components/layout/navegacao";
import { NotificacoesCompras } from "@/features/compras/notificacoes";
import { api } from "@/lib/api";

export function AuthShell({ children }: { children: ReactNode }) {
  const caminho = usePathname();
  const router = useRouter();
  const [autenticado, setAutenticado] = useState(false);
  useEffect(() => {
    if (caminho === "/login") return;
    let ativo = true;
    api.obter("auth/me").then(() => { if (ativo) setAutenticado(true); }).catch(() => {
      if (ativo) { setAutenticado(false); router.replace("/login"); }
    });
    return () => { ativo = false; };
  }, [caminho, router]);

  if (caminho === "/login") return <main id="conteudo" className="min-h-screen">{children}</main>;
  if (!autenticado) return <div role="status" className="grid min-h-screen place-items-center text-sm text-muted-foreground">Verificando acesso…</div>;
  return <>
    <a href="#conteudo" className="sr-only z-50 rounded-md bg-primary px-3 py-2 text-primary-foreground focus:not-sr-only focus:fixed focus:top-2 focus:left-2">Pular para o conteúdo</a>
    <BarraLateral />
    <div className="md:pl-60">
      <header className="flex h-14 items-center gap-2 border-b bg-card px-4 md:px-8"><span className="grid size-7 place-items-center rounded-md bg-primary text-xs font-bold text-primary-foreground md:hidden" aria-hidden="true">F</span><span className="font-semibold tracking-tight md:hidden">Financeiro</span><div className="ml-auto"><NotificacoesCompras /></div></header>
      <main id="conteudo" tabIndex={-1} className="mx-auto grid max-w-6xl grid-cols-1 gap-6 px-4 pt-6 pb-[calc(6rem+env(safe-area-inset-bottom))] md:px-8 md:pt-8 md:pb-12">{children}</main>
    </div>
    <BarraInferior />
  </>;
}
