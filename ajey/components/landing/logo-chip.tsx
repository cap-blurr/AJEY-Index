"use client";
import { useState } from "react";
import s from "./logo-chip.module.css";

export default function LogoChip({ symbol, icon, size = 36 }: { symbol: string; icon: string | null; size?: number }) {
  const [broken, setBroken] = useState(false);
  if (icon && !broken) {
    return (
      // Token artwork comes from many issuers; do not proxy arbitrary image hosts.
      // eslint-disable-next-line @next/next/no-img-element
      <img
        className={s.logo}
        src={icon}
        alt={symbol}
        width={size}
        height={size}
        loading="lazy"
        decoding="async"
        referrerPolicy="no-referrer"
        onError={() => setBroken(true)}
      />
    );
  }
  return (
    <span className={s.chip} style={{ width: size, height: size }} role="img" aria-label={symbol}>
      {symbol.replace(/^\$/, "").slice(0, 3)}
    </span>
  );
}
