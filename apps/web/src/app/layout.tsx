import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import type { ReactNode } from "react";
import { iniciarAparencia } from "@/components/preferencias/configuracao";
import { AuthShell } from "./auth-shell";
import { Providers } from "./providers";
import "./globals.css";

const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });

export const metadata: Metadata = {
  applicationName: "Financeiro",
  title: { default: "Financeiro", template: "%s · Financeiro" },
  description: "Controle financeiro da família: gastos, receitas, faturas e parcelas.",
  appleWebApp: { capable: true, title: "Financeiro", statusBarStyle: "default" },
  formatDetection: { telephone: false },
  icons: {
    icon: [
      { url: "/marca/favicon.png", sizes: "32x32", type: "image/png" },
      { url: "/marca/favicon.svg", sizes: "any", type: "image/svg+xml" },
    ],
    apple: { url: "/icons/apple-icon-180.png?v=marca", sizes: "180x180" },
  },
};

export const viewport: Viewport = {
  viewportFit: "cover",
  themeColor: "#100e19",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="pt-BR" suppressHydrationWarning className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}>
      <head><script dangerouslySetInnerHTML={{ __html: iniciarAparencia }} /></head>
      <body className="min-h-full">
        <Providers>
          <AuthShell>{children}</AuthShell>
        </Providers>
      </body>
    </html>
  );
}
