import type { Metadata, Viewport } from "next";
import "../globals.css";
import { fontVariables } from "@/components/landing/fonts";

export const metadata: Metadata = {
  title: "AjeyMarkets — Protocol Admin & Guardian Console",
  description:
    "Restricted 5-role governance, Emergency Mint Pause circuit breaker, and Solana Devnet protocol operations.",
  icons: { icon: "/favicon.svg", shortcut: "/favicon.svg" },
  robots: { index: false, follow: false },
};

export const viewport: Viewport = { themeColor: "#0d0420", colorScheme: "dark" };

export default function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className={fontVariables}>
      <body>
        {children}
        <div className="fx-grain" aria-hidden="true" />
        <div className="fx-scan" aria-hidden="true" />
      </body>
    </html>
  );
}
