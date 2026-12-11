import type { Metadata, Viewport } from "next";
import "../globals.css";
import { fontVariables } from "@/components/landing/fonts";
import { AppShellProvider } from "@/components/app/app-shell";
export const metadata: Metadata = {
  title: "AjeyMarkets — Solana Meme Index Terminal",
  description:
    "Discover surging Solana narratives, launch capped on-chain meme indexes with 60/40 creator fees, and trade non-custodial vaults.",
  icons: { icon: "/favicon.svg", shortcut: "/favicon.svg" },
};
export const viewport: Viewport = { themeColor: "#0d0420", colorScheme: "dark" };
export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className={fontVariables}>
      <body>
        <AppShellProvider>{children}</AppShellProvider>
        <div className="fx-grain" aria-hidden="true" />
        <div className="fx-scan" aria-hidden="true" />
      </body>
    </html>
  );
}
