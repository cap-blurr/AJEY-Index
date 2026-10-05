"use client";
import { useEffect, useState } from "react";
import { copy } from "@/lib/landing/copy";
import { ButtonLink, Chrome, Neon, cx } from "./ui";
import s from "./nav.module.css";

export default function Nav() {
  const [solid, setSolid] = useState(false);
  useEffect(() => {
    let frame = 0;
    const update = () => {
      frame = 0;
      setSolid(window.scrollY > 40);
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      cancelAnimationFrame(frame);
    };
  }, []);
  return (
    <header className={cx(s.nav, solid && s.solid)}>
      <a href="#top" className={s.logo} aria-label="AjeyMarkets, back to top">
        <Chrome className={s.aj}>AJEY</Chrome>
        <Neon className={s.mk}>Markets</Neon>
      </a>
      <nav aria-label="Sections" className={s.links}>
        {copy.nav.links.map((link) => (
          <a key={link.href} href={link.href}>
            {link.label}
          </a>
        ))}
      </nav>
      <ButtonLink href="/app" className={s.cta}>
        {copy.nav.cta} →
      </ButtonLink>
    </header>
  );
}
