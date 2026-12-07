import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./globals.css";

export const metadata: Metadata = {
  title: "Konnexy Menu — Fundação",
  description:
    "Micro-SaaS multi-tenant de cardápio digital e pedidos internos para estabelecimentos alimentícios.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: ReactNode;
}>) {
  return (
    <html lang="pt-BR">
      <body className="min-h-screen antialiased">
        <a
          href="#conteudo-principal"
          className="sr-only focus:not-sr-only focus:fixed focus:top-4 focus:left-4 focus:z-50 focus:rounded-lg focus:bg-slate-900 focus:px-4 focus:py-2 focus:text-sm focus:font-medium focus:text-white focus:outline-none focus:ring-2 focus:ring-slate-900 focus:ring-offset-2"
        >
          Pular para o conteúdo principal
        </a>
        {children}
      </body>
    </html>
  );
}
