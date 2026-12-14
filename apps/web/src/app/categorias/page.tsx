import type { Metadata } from "next";
import { Categorias } from "@/features/categorias/categorias";

export const metadata: Metadata = { title: "Categorias" };

export default function PaginaCategorias() {
  return <Categorias />;
}
