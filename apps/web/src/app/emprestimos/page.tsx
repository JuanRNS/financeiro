import type { Metadata } from "next";
import { Emprestimos } from "@/features/emprestimos/emprestimos";

export const metadata: Metadata = { title: "Empréstimos e financiamentos" };

export default function PaginaEmprestimos() {
  return <Emprestimos />;
}
