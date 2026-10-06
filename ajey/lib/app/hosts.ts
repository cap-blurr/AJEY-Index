// What Django (the bull) and Porky (the bear) say inside the market terminal.
// Pure functions of market numbers, so the lines stay honest about what the data shows.

import type { Who } from "../landing/copy.ts";

export type HostLine = { who: Who; text: string };
export type HostState = "loading" | "error" | "empty" | "wallet";

const FLAT = 0.5;
const BIG = 10;

/** Commentary on an index level's move (in percent). Stale or missing data always goes to Porky. */
export function boardLine(change: number | null | undefined, stale: boolean): HostLine {
  if (stale) return { who: "porky", text: "These prints are old. No fresh tape, no hot takes." };
  if (change == null || !Number.isFinite(change)) return { who: "porky", text: "Level's withheld until every price checks in. Patience." };
  if (change >= BIG) return { who: "django", text: "Number go up. I told you. I always tell you." };
  if (change > FLAT) return { who: "django", text: "Green candles. My favourite colour." };
  if (change <= -BIG) return { who: "porky", text: "Somebody check on Django (former slave)." };
  if (change < -FLAT) return { who: "porky", text: "Red day. Not saying I called it. I called it." };
  return { who: "django", text: "Sideways is just a launchpad." };
}

/** Commentary on a single token's 24h move (in percent) inside the quote panel. */
export function quoteLine(change: number | null | undefined): HostLine {
  if (change == null || !Number.isFinite(change)) return { who: "porky", text: "No 24h move on file. Check the mint before anything else." };
  const move = Math.abs(change).toFixed(2);
  return change >= 0
    ? { who: "django", text: `Up ${move}% today. Fortune favours the furry.` }
    : { who: "porky", text: `Down ${move}% today. Read the route twice.` };
}

const STATES: Record<HostState, HostLine> = {
  loading: { who: "django", text: "Rewinding the tape. Prices in a sec." },
  error: { who: "porky", text: "Feed's down. We don't make numbers up around here." },
  empty: { who: "django", text: "Empty bag? Let's fix that." },
  wallet: { who: "porky", text: "Connect a wallet first. Your keys, your problem." },
};

export function stateLine(state: HostState): HostLine {
  return STATES[state];
}
