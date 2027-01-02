"use client";

import { cn } from "cn";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

const ABAS = [
  { href: "/pluggy", rotulo: "Conexões" },
  { href: "/pluggy/faturas", rotulo: "Faturas importadas" },
  { href: "/pluggy/configuracoes", rotulo: "Configurações" },
];

export default function LayoutPluggy({ children }: { children: ReactNode }) {
  const caminho = usePathname();
  return (
    <>
      <nav aria-label="Pluggy" className="flex flex-wrap gap-2 border-b pb-2">
        {ABAS.map(({ href, rotulo }) => (
          <Link key={href} href={href} aria-current={caminho === href ? "page" : undefined}
            className={cn("inline-flex min-h-11 items-center rounded-lg px-3 text-sm font-medium text-muted-foreground hover:bg-surface-hover hover:text-foreground",
              caminho === href && "bg-accent text-accent-foreground")}>
            {rotulo}
          </Link>
        ))}
      </nav>
      {children}
    </>
  );
}
