import type { Metadata } from "next";
import { FaturasPluggy } from "@/features/faturas/faturas-pluggy";

export const metadata: Metadata = { title: "Faturas da Pluggy" };

export default function PaginaFaturasPluggy() {
  return <FaturasPluggy />;
}
