import type { Metadata } from "next";
import { ExtratoCartao } from "@/features/contas/extrato-cartao";

export const metadata: Metadata = { title: "Faturas e gastos do cartão" };

export default async function PaginaExtratoCartao({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <ExtratoCartao id={id} />;
}
