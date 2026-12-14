import type { Metadata } from "next";
import { Faturas } from "@/features/faturas/faturas";

export const metadata: Metadata = { title: "Faturas" };

export default function PaginaFaturas() {
  return <Faturas />;
}
