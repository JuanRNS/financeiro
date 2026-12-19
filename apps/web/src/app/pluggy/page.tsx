import type { Metadata } from "next";
import { ConexoesBancarias } from "@/features/pluggy/conexoes-bancarias";

export const metadata: Metadata = { title: "Pluggy" };

export default function Pagina() {
  return <ConexoesBancarias />;
}
