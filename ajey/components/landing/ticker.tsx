"use client";
import { formatChange, formatPrice } from "@/lib/landing/market-feed";
import { useLiveMarket } from "./live-market";
import { cx } from "./ui";
import s from "./ticker.module.css";

export default function Ticker({ className }: { className?: string }) {
  const { feed, status } = useLiveMarket();
  const items = (
    <>
      <span className={s.lead}>AJ500 · {feed.aj500Count} memes</span>
      {feed.ticker.map((row, i) => {
        const price = formatPrice(row.price);
        const change = formatChange(row.change24h);
        return (
          <span key={`${row.symbol}-${i}`} className={s.item}>
            <b>{row.symbol}</b>
            {price && <span>{price}</span>}
            {change && <span className={s[change.direction]}>{change.text}</span>}
          </span>
        );
      })}
    </>
  );
  return (
    <div className={cx(s.ticker, className)}>
      {status === "unavailable" && <span className={s.note}>prices unavailable</span>}
      <div className={s.viewport} role="region" aria-label="AJ 500 prices">
        <div className={s.track}>
          <div className={s.group}>{items}</div>
          <div className={s.group} aria-hidden="true">
            {items}
          </div>
        </div>
      </div>
    </div>
  );
}
