"use client";

import { cn } from "cn";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

const ABAS = [
  { href: "/pluggy", rotulo: "Conexões" },
  { href: "/pluggy/faturas", rotulo: "Faturas importadas" },
];

export default function LayoutPluggy({ children }: { children: ReactNode }) {
  const caminho = usePathname();
  return (
    <>
      <nav aria-label="Pluggy" className="flex gap-4 border-b">
        {ABAS.map(({ href, rotulo }) => (
          <Link key={href} href={href} aria-current={caminho === href ? "page" : undefined}
            className={cn("border-b-2 border-transparent px-1 pb-2 text-sm font-medium text-muted-foreground hover:text-foreground",
              caminho === href && "border-primary text-primary")}>
            {rotulo}
          </Link>
        ))}
      </nav>
      {children}
    </>
  );
}
