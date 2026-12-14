import type { Metadata } from "next";
import { Contas } from "@/features/contas/contas";

export const metadata: Metadata = { title: "Contas e cartões" };

export default function PaginaContas() {
  return <Contas />;
}
