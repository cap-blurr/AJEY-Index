import type { Metadata, Viewport } from "next";
import "../globals.css";
import { fontVariables } from "@/components/landing/fonts";
import { AppShellProvider } from "@/components/app/app-shell";
import { siteUrl } from "@/lib/site";

const DEFAULT_TITLE = "AjeyMarkets — Solana Meme Index Markets";
const DEFAULT_DESC =
  "Spin a diversified Solana meme index, backtest live CoinGecko ROI, launch on-chain in 1 signature, and earn 60% creator fees.";

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: DEFAULT_TITLE,
  description: DEFAULT_DESC,
  icons: { icon: "/favicon.svg", shortcut: "/favicon.svg" },
  openGraph: {
    title: DEFAULT_TITLE,
    description: DEFAULT_DESC,
    type: "website",
    siteName: "AjeyMarkets",
    images: [
      {
        url: "/og/vault/app",
        width: 1200,
        height: 630,
        type: "image/png",
        alt: "AjeyMarkets — Solana Meme Index Markets",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: DEFAULT_TITLE,
    description: DEFAULT_DESC,
    images: ["/og/vault/app"],
  },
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
