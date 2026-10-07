"use client";
import { heroPlayerScript } from "./hero-player";

/**
 * Emits the hero player as an inline script during server rendering only. A client component, so the RSC
 * payload carries a reference to it instead of a second copy of the script; in the browser bundle
 * `typeof window` is a constant, so the string is dropped as dead code. The browser runs the server's copy
 * while parsing; React keeps that element as it is when hydrating (suppressHydrationWarning).
 */
export function HeroPlayerScript() {
  return (
    <script
      type={typeof window === "undefined" ? "text/javascript" : "text/plain"}
      suppressHydrationWarning
      dangerouslySetInnerHTML={{ __html: typeof window === "undefined" ? heroPlayerScript : "" }}
    />
  );
}
