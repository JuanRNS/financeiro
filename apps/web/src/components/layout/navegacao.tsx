"use client";

import { cn } from "cn";
import {
  ArrowLeftRightIcon,
  CalendarSyncIcon,
  CreditCardIcon,
  CableIcon,
  EllipsisIcon,
  HandCoinsIcon,
  LandmarkIcon,
  LayoutDashboardIcon,
  LogOutIcon,
  ReceiptTextIcon,
  ShoppingBagIcon,
  PlugIcon,
  TagsIcon,
  WalletIcon,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useRef, useState } from "react";
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { api } from "@/lib/api";

async function sair(): Promise<void> {
  await api.criar("auth/logout");
  window.location.assign("/login");
}

const ITENS = [
  { href: "/", rotulo: "Painel", Icone: LayoutDashboardIcon },
  { href: "/lancamentos", rotulo: "Lançamentos", Icone: ArrowLeftRightIcon },
  { href: "/receitas", rotulo: "Receitas", Icone: HandCoinsIcon },
  { href: "/faturas", rotulo: "Faturas", Icone: ReceiptTextIcon },
  { href: "/compras", rotulo: "Compras", Icone: ShoppingBagIcon },
  { href: "/parcelamentos", rotulo: "Parcelamentos", Icone: CreditCardIcon },
  { href: "/emprestimos", rotulo: "Empréstimos", Icone: LandmarkIcon },
  { href: "/recorrencias", rotulo: "Recorrências", Icone: CalendarSyncIcon },
  { href: "/contas", rotulo: "Contas", Icone: WalletIcon },
  { href: "/categorias", rotulo: "Categorias", Icone: TagsIcon },
  { href: "/pluggy", rotulo: "Pluggy", Icone: PlugIcon },
  { href: "/mcp", rotulo: "MCP", Icone: CableIcon },
] as const;

function ativo(caminho: string, href: string): boolean {
  return href === "/" ? caminho === "/" : caminho === href || caminho.startsWith(`${href}/`);
}

export function BarraLateral() {
  const caminho = usePathname();
  return (
    <aside className="fixed inset-y-0 left-0 hidden w-60 flex-col overflow-y-auto border-r bg-card md:flex">
      <div className="flex h-16 shrink-0 items-center gap-2 px-5">
        <span className="grid size-8 place-items-center rounded-lg bg-primary text-sm font-bold text-primary-foreground" aria-hidden="true">
          F
        </span>
        <span className="text-base font-semibold tracking-tight">Financeiro</span>
      </div>
      <nav aria-label="Principal" className="grid gap-0.5 px-3 py-2">
        {ITENS.map(({ href, rotulo, Icone }) => {
          const atual = ativo(caminho, href);
          return (
            <Link
              key={href}
              href={href}
              aria-current={atual ? "page" : undefined}
              className={cn(
                "flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-ring",
                atual ? "bg-accent font-semibold text-accent-foreground" : "text-muted-foreground hover:bg-muted hover:text-foreground",
              )}
            >
              <Icone className="size-4" aria-hidden="true" />
              {rotulo}
            </Link>
          );
        })}
      </nav>
      <button type="button" onClick={() => void sair()} className="mx-3 mt-auto mb-4 flex items-center gap-3 rounded-lg px-3 py-2 text-sm text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring"><LogOutIcon className="size-4" aria-hidden="true" />Sair</button>
    </aside>
  );
}

// No celular cabem quatro atalhos fixos; o resto fica no "Mais".
const FIXOS = ITENS.slice(0, 4);
const EXTRAS = ITENS.slice(4);

const ITEM_INFERIOR =
  "flex min-h-12 w-full flex-col items-center justify-center gap-1 rounded-md px-0.5 py-1.5 text-xs font-medium text-muted-foreground focus-visible:-outline-offset-2 focus-visible:outline-2 focus-visible:outline-ring";

export function BarraInferior() {
  const caminho = usePathname();
  const [maisAberto, setMaisAberto] = useState(false);
  const primeiroLink = useRef<HTMLAnchorElement>(null);
  const extraAtivo = EXTRAS.some(({ href }) => ativo(caminho, href));

  return (
    <nav
      aria-label="Principal"
      className="fixed inset-x-0 bottom-0 z-40 border-t bg-card pb-[env(safe-area-inset-bottom)] md:hidden"
    >
      <ul className="grid grid-cols-[1fr_1.3fr_repeat(3,1fr)] gap-0.5 p-1">
        {FIXOS.map(({ href, rotulo, Icone }) => {
          const atual = ativo(caminho, href);
          return (
            <li key={href}>
              <Link href={href} aria-current={atual ? "page" : undefined} className={cn(ITEM_INFERIOR, atual && "bg-accent text-accent-foreground")}>
                <Icone className="size-5" aria-hidden="true" />
                {rotulo}
              </Link>
            </li>
          );
        })}
        <li>
          {/* O Dialog do Radix dá aria-expanded/aria-controls ao gatilho, prende o foco, fecha com Esc e devolve o foco. */}
          <Dialog open={maisAberto} onOpenChange={setMaisAberto}>
            <DialogTrigger className={cn(ITEM_INFERIOR, extraAtivo && "bg-accent text-accent-foreground")}>
              <EllipsisIcon className="size-5" aria-hidden="true" />
              Mais
            </DialogTrigger>
            <DialogContent
              onOpenAutoFocus={(evento) => {
                evento.preventDefault();
                primeiroLink.current?.focus();
              }}
              className="top-auto bottom-0 max-h-dvh max-w-full translate-y-0 rounded-b-none pb-[calc(1rem+env(safe-area-inset-bottom))] sm:max-w-full">
              <DialogTitle>Mais seções</DialogTitle>
              <DialogDescription className="sr-only">Outras telas do Financeiro.</DialogDescription>
              <ul className="grid gap-1">
                {EXTRAS.map(({ href, rotulo, Icone }, indice) => {
                  const atual = ativo(caminho, href);
                  return (
                    <li key={href}>
                      <Link
                        href={href}
                        aria-current={atual ? "page" : undefined}
                        ref={indice === 0 ? primeiroLink : undefined}
                        onClick={() => setMaisAberto(false)}
                        className={cn(
                          "flex items-center gap-3 rounded-lg px-3 py-3 text-sm font-medium hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring",
                          atual && "bg-accent text-accent-foreground",
                        )}
                      >
                        <Icone className="size-5 text-muted-foreground" aria-hidden="true" />
                        {rotulo}
                      </Link>
                    </li>
                  );
                })}
              </ul>
              <button type="button" onClick={() => void sair()} className="flex items-center gap-3 rounded-lg px-3 py-3 text-sm font-medium hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring"><LogOutIcon className="size-5" aria-hidden="true" />Sair</button>
            </DialogContent>
          </Dialog>
        </li>
      </ul>
    </nav>
  );
}
