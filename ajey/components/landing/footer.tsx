import { copy } from "@/lib/landing/copy";
import { Chrome, Neon } from "./ui";
import s from "./footer.module.css";

export default function Footer() {
  return (
    <footer className={s.footer}>
      <div className={s.top}>
        <a href="#top" className={s.logo} aria-label="AjeyMarkets, back to top">
          <Chrome className={s.aj}>AJEY</Chrome>
          <Neon className={s.mk}>Markets</Neon>
        </a>
        <nav aria-label="Footer" className={s.links}>
          {copy.nav.links.map((link) => (
            <a key={link.href} href={link.href}>
              {link.label}
            </a>
          ))}
          <a href="/app">{copy.nav.cta} →</a>
        </nav>
      </div>
      <p className={s.disclaimer}>{copy.footer.disclaimer}</p>
      <p className={s.rights}>{copy.footer.rights}</p>
    </footer>
  );
}
