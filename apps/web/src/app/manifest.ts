import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Financeiro",
    short_name: "Financeiro",
    description: "Controle financeiro da família: gastos, receitas, faturas e parcelas.",
    lang: "pt-BR",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#100e19",
    theme_color: "#100e19",
    icons: [
      { src: "/icons/icon-192.png?v=marca", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png?v=marca", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/icon-maskable-512.png?v=marca", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
