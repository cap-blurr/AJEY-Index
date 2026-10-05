import type { Metadata } from "next";
import { fontVariables } from "@/components/landing/fonts";
import s from "./not-found.module.css";

export const metadata: Metadata = { title: "404 — Rugged | AjeyMarkets" };

export default function GlobalNotFound() {
  return (
    <html lang="en" className={fontVariables}>
      <body className={s.page}>
        <main className={s.main}>
          <p className={s.osd}>▶ TRACKING ERROR · 404</p>
          <h1 className={s.title}>
            THIS PAGE
            <br />
            GOT RUGGED.
          </h1>
          <p className={s.porky}>
            <b>Porky:</b> “Told you.”
          </p>
          <div className={s.links}>
            {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- crossing root layouts needs a full page load */}
            <a href="/">Back to the pool</a>
            <a href="/app">Enter app →</a>
          </div>
        </main>
      </body>
    </html>
  );
}
