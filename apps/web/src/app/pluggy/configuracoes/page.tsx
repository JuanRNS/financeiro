import type { Metadata } from "next";
import { ConfiguracoesPluggy } from "@/features/pluggy/configuracoes-pluggy";

export const metadata: Metadata = { title: "Configurações da Pluggy" };

export default function Pagina() {
  return <ConfiguracoesPluggy />;
}
