import { Suspense } from "react";
import { Carregando } from "@/components/estados";
import { Painel } from "@/features/painel/painel";

export default function PaginaPainel() {
  return (
    <Suspense fallback={<Carregando />}>
      <Painel />
    </Suspense>
  );
}
