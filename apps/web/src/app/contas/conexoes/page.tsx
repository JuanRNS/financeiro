import type { Metadata } from "next";
import { ConexoesBancarias } from "@/features/contas/conexoes-bancarias";

export const metadata: Metadata = { title: "Conexões bancárias" };

export default function PaginaConexoesBancarias() {
  return <ConexoesBancarias />;
}
