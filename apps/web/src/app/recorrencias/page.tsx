import type { Metadata } from "next";
import { Recorrencias } from "@/features/recorrencias/recorrencias";

export const metadata: Metadata = { title: "Recorrências" };

export default function PaginaRecorrencias() {
  return <Recorrencias />;
}
