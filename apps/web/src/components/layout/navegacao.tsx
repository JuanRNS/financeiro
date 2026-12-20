"use client";

import { cn } from "cn";
import {
  ArrowLeftRightIcon, CableIcon, CalendarSyncIcon, CreditCardIcon, EllipsisIcon,
  HandCoinsIcon, LandmarkIcon, LayoutDashboardIcon, LogOutIcon, PlugIcon, PlusIcon,
  ReceiptTextIcon, ShoppingBagIcon, TagsIcon, WalletIcon,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { AlertaErro } from "@/components/estados";
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { api } from "@/lib/api";

const PAINEL = { href: "/", rotulo: "Painel", Icone: LayoutDashboardIcon };
const MOVIMENTOS = { href: "/lancamentos", rotulo: "Lançamentos", Icone: ArrowLeftRightIcon };
const FATURAS = { href: "/faturas", rotulo: "Faturas", Icone: ReceiptTextIcon };
const FIXOS = new Set([PAINEL.href, MOVIMENTOS.href, FATURAS.href]);
const GRUPOS = [
  { titulo: "Dia a dia", itens: [
    PAINEL, MOVIMENTOS, { href: "/receitas", rotulo: "Receitas previstas", Icone: HandCoinsIcon },
  ] },
  { titulo: "Cartões", itens: [
    FATURAS,
    { href: "/compras", rotulo: "Compras", Icone: ShoppingBagIcon },
    { href: "/parcelamentos", rotulo: "Parcelamentos", Icone: CreditCardIcon },
  ] },
  { titulo: "Planejamento", itens: [
    { href: "/emprestimos", rotulo: "Empréstimos", Icone: LandmarkIcon },
    { href: "/recorrencias", rotulo: "Recorrências", Icone: CalendarSyncIcon },
  ] },
  { titulo: "Organização", itens: [
    { href: "/contas", rotulo: "Contas e cartões", Icone: WalletIcon },
    { href: "/categorias", rotulo: "Categorias", Icone: TagsIcon },
  ] },
  { titulo: "Integrações", itens: [
    { href: "/pluggy", rotulo: "Pluggy", Icone: PlugIcon },
    { href: "/mcp", rotulo: "MCP", Icone: CableIcon },
  ] },
];
const EXTRAS = GRUPOS.map(({ titulo, itens }) => ({ titulo, itens: itens.filter(({ href }) => !FIXOS.has(href)) }));

const ITEM = "flex min-h-11 min-w-0 items-center gap-3 rounded-lg px-3 text-sm font-medium text-muted-foreground hover:bg-surface-hover hover:text-foreground";
const ITEM_INFERIOR = "flex min-h-12 w-full min-w-0 flex-col items-center justify-center gap-1 rounded-lg py-1 text-[11px] font-medium text-muted-foreground focus-visible:-outline-offset-2";
const ATIVO = "bg-accent text-accent-foreground";

function ativo(caminho: string, href: string): boolean {
  return caminho === href || (href !== "/" && caminho.startsWith(`${href}/`));
}

function Sair() {
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState<unknown>(null);
  async function sair() {
    setOcupado(true);
    setErro(null);
    try {
      await api.criar("auth/logout");
      window.location.assign("/login");
    } catch (falha) {
      setErro(falha);
      setOcupado(false);
    }
  }
  return (
    <div className="grid gap-2">
      <button type="button" disabled={ocupado} onClick={() => void sair()} className={ITEM}>
        <LogOutIcon className="size-4" aria-hidden="true" />{ocupado ? "Saindo…" : "Sair"}
      </button>
      <AlertaErro erro={erro} />
    </div>
  );
}

function GruposNavegacao({ grupos, aoNavegar }: { grupos: typeof GRUPOS; aoNavegar?: () => void }) {
  const caminho = usePathname();
  return grupos.map(({ titulo, itens }) => (
    <section key={titulo} className="grid gap-1">
      <h2 className="px-3 text-xs font-medium text-muted-foreground">{titulo}</h2>
      <ul className="grid gap-0.5">
        {itens.map(({ href, rotulo, Icone }) => {
          const atual = ativo(caminho, href);
          return (
            <li key={href}>
              <Link href={href} aria-current={atual ? "page" : undefined} onClick={aoNavegar} className={cn(ITEM, atual && ATIVO)}>
                <Icone className="size-4 shrink-0" aria-hidden="true" />{rotulo}
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  ));
}

export function BarraLateral() {
  return (
    <aside className="fixed inset-y-0 left-0 z-30 hidden w-60 flex-col border-r bg-background-secondary lg:flex">
      <Link href="/" className="mx-3 my-3 flex min-h-12 shrink-0 items-center gap-3 rounded-lg px-3">
        <span className="grid size-9 place-items-center rounded-xl bg-primary text-sm font-bold text-primary-foreground" aria-hidden="true">F</span>
        <span className="font-semibold tracking-tight">Financeiro</span>
      </Link>
      <nav aria-label="Principal" className="grid min-h-0 content-start gap-4 overflow-y-auto px-3 py-2">
        <GruposNavegacao grupos={GRUPOS} />
      </nav>
      <div className="mt-auto border-t p-3"><Sair /></div>
    </aside>
  );
}

export function BarraInferior({ aoAdicionar }: { aoAdicionar: () => void }) {
  const caminho = usePathname();
  const [mais, setMais] = useState(false);
  const emMais = EXTRAS.some(({ itens }) => itens.some(({ href }) => ativo(caminho, href)));
  function item({ href, rotulo, Icone }: (typeof GRUPOS)[number]["itens"][number]) {
    const atual = ativo(caminho, href);
    return (
      <li>
        <Link href={href} aria-current={atual ? "page" : undefined} className={cn(ITEM_INFERIOR, atual && ATIVO)}>
          <Icone className="size-5" aria-hidden="true" />{rotulo}
        </Link>
      </li>
    );
  }

  return (
    <nav aria-label="Principal" className="fixed inset-x-0 bottom-0 z-40 border-t bg-card px-[max(0.25rem,env(safe-area-inset-left),env(safe-area-inset-right))] pb-[env(safe-area-inset-bottom)] lg:hidden">
      <ul className="mx-auto grid max-w-xl grid-cols-[repeat(5,minmax(0,1fr))] items-center gap-0.5 py-1">
        {item(PAINEL)}
        {item({ ...MOVIMENTOS, rotulo: "Movimentos" })}
        <li>
          <button type="button" id="adicionar-movimento" aria-haspopup="dialog" onClick={aoAdicionar} className={cn(ITEM_INFERIOR, "text-foreground")}>
            <span className="grid size-8 place-items-center rounded-full bg-contrast text-contrast-foreground"><PlusIcon className="size-5" aria-hidden="true" /></span>
            Adicionar
          </button>
        </li>
        {item(FATURAS)}
        <li>
          <Dialog open={mais} onOpenChange={setMais}>
            <DialogTrigger className={cn(ITEM_INFERIOR, emMais && ATIVO)}>
              <EllipsisIcon className="size-5" aria-hidden="true" />Mais
            </DialogTrigger>
            <DialogContent painel="inferior">
              <DialogTitle>Mais seções</DialogTitle>
              <DialogDescription className="sr-only">Outras telas do Financeiro.</DialogDescription>
              <nav aria-label="Mais seções" className="grid gap-4">
                <GruposNavegacao grupos={EXTRAS} aoNavegar={() => setMais(false)} />
              </nav>
              <Sair />
            </DialogContent>
          </Dialog>
        </li>
      </ul>
    </nav>
  );
}
