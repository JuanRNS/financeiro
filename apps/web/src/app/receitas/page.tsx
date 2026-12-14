import type { Metadata } from "next";
import { Receitas } from "@/features/receitas/receitas";

export const metadata: Metadata = { title: "Receitas previstas" };

export default function PaginaReceitas() {
  return <Receitas />;
}
