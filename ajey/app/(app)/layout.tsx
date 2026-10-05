import type { Metadata, Viewport } from "next";
import "../globals.css";
import { fontVariables } from "@/components/landing/fonts";
export const metadata: Metadata = {
  title: "AjeyMarkets — Market terminal",
  description:
    "Explore, compose and simulate Solana memecoin indexes. Powered by curiosity. Connected to Meteora.",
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
        {children}
        <div className="fx-grain" aria-hidden="true" />
        <div className="fx-scan" aria-hidden="true" />
      </body>
    </html>
  );
}
