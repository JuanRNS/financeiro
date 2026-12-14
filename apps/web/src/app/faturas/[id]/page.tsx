import type { Metadata } from "next";
import { FaturaDetalhe } from "@/features/faturas/fatura-detalhe";

export const metadata: Metadata = { title: "Fatura" };

export default async function PaginaFatura({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <FaturaDetalhe id={id} />;
}
