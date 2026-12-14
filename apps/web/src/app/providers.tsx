"use client";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { SerwistProvider } from "@serwist/turbopack/react";
import { useState } from "react";
import "@/lib/zod-pt";
import type { ReactNode } from "react";

function criarCliente(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: { staleTime: 30_000, retry: 1, refetchOnWindowFocus: true },
    },
  });
}

export function Providers({ children }: { children: ReactNode }) {
  const [cliente] = useState(criarCliente);
  return (
    <SerwistProvider swUrl="/serwist/sw.js" disable={process.env.NODE_ENV === "development"}>
      <QueryClientProvider client={cliente}>{children}</QueryClientProvider>
    </SerwistProvider>
  );
}
