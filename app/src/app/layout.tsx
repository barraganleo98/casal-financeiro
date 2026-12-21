import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Casal Financeiro",
  description: "Controle financeiro multi-entidade (PJ + PF) do casal.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="pt-BR">
      <body>{children}</body>
    </html>
  );
}
