import type { Metadata } from "next";
import { Compras } from "@/features/compras/compras";

export const metadata: Metadata = { title: "Compras" };

export default function PaginaCompras() {
  return <Compras />;
}
