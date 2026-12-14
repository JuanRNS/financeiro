import type { Metadata } from "next";
import { Suspense } from "react";
import { Carregando } from "@/components/estados";
import { Lancamentos } from "@/features/lancamentos/lancamentos";

export const metadata: Metadata = { title: "Lançamentos" };

export default function PaginaLancamentos() {
  return (
    <Suspense fallback={<Carregando />}>
      <Lancamentos />
    </Suspense>
  );
}
