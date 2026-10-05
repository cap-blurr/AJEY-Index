"use client";
import { Skull } from "lucide-react";
import { copy } from "@/lib/landing/copy";
import { useLiveMarket } from "./live-market";
import { cssVars } from "./ui";
import s from "./slot-machine.module.css";

const SPINS = 7; // symbols that roll past before the skull
const END = -(SPINS / (SPINS + 1)) * 100; // yPercent that lands the skull in the window

export default function SlotMachine() {
  const { feed } = useLiveMarket();
  const symbols = feed.ticker.map((row) => row.symbol);
  const reel = (offset: number) =>
    Array.from({ length: SPINS }, (_, i) => symbols[(i * 3 + offset) % Math.max(symbols.length, 1)] ?? "MEME");
  return (
    <div className={s.machine} data-machine role="img" aria-label={copy.problem.slotLabel}>
      <div className={s.reels} aria-hidden="true">
        {[0, 2, 4].map((offset) => (
          <div key={offset} className={s.window}>
            <div className={s.strip} data-reel data-end={END} style={cssVars({ "--end": `${END}%` })}>
              {reel(offset).map((symbol, i) => (
                <span key={i} className={s.cell}>
                  {symbol}
                </span>
              ))}
              <span className={s.cell}>
                <Skull className={s.skull} aria-hidden="true" />
              </span>
            </div>
          </div>
        ))}
      </div>
      <span className={s.stamp} data-stamp aria-hidden="true">
        {copy.problem.stamp}
      </span>
    </div>
  );
}
