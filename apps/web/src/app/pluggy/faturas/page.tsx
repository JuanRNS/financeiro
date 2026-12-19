import type { Metadata } from "next";
import { FaturasPluggy } from "@/features/pluggy/faturas-pluggy";

export const metadata: Metadata = { title: "Faturas da Pluggy" };

export default function Pagina() {
  return <FaturasPluggy />;
}
