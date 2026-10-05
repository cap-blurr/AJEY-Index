import type { Metadata, Viewport } from "next";
import "lenis/dist/lenis.css";
import "./landing.css";
import { fontVariables } from "@/components/landing/fonts";
import { InlineScript } from "@/components/landing/inline-script";
import { copy } from "@/lib/landing/copy";

const site = process.env.NEXT_PUBLIC_SITE_URL ?? "https://ajeymarkets.vercel.app";

export const metadata: Metadata = {
  metadataBase: new URL(site),
  title: copy.meta.title,
  description: copy.meta.description,
  icons: { icon: "/favicon.svg", shortcut: "/favicon.svg" },
  openGraph: { title: copy.meta.title, description: copy.meta.description, type: "website", siteName: "AjeyMarkets" },
  twitter: { card: "summary_large_image", title: copy.meta.title, description: copy.meta.description },
};

export const viewport: Viewport = { themeColor: "#0d0420", colorScheme: "dark" };

const MOTION_BOOT =
  'try{if(matchMedia("(prefers-reduced-motion: no-preference)").matches)document.documentElement.classList.add("motion-ok")}catch(e){}';

export default function LandingLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={fontVariables} suppressHydrationWarning>
      <head>
        <InlineScript html={MOTION_BOOT} />
      </head>
      <body>{children}</body>
    </html>
  );
}
