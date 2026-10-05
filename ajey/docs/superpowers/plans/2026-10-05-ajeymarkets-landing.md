# AjeyMarkets Landing Page Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ship a GSAP-driven, 80s Miami Vice landing page at `/` that sells the AJ 500 meme index through Django (the bull) and Porky (the bear). The existing market terminal moves to `/app`.

**Architecture:**
- **Routing.** Two root layouts via route groups, `app/(landing)` and `app/(app)`, so the app's 4,000-line global stylesheet never leaks into the landing page.
- **Rendering.** The landing page is a server-rendered page whose markup is each section's *final* state. Client components add GSAP ScrollTrigger choreography through `gsap.matchMedia()`, with desktop, mobile and reduced modes.
- **Live data.** Prices come from the existing `/api/markets` through one client context. Pure, tested functions shape the data, and the committed snapshot is the fallback.

**Tech Stack:** Next.js 16.3 (webpack) · React 19 · TypeScript 5.9 · CSS Modules · `gsap` 3.15 (ScrollTrigger, SplitText, DrawSVGPlugin) · `@gsap/react` 2.1 · `lenis` 1.3 · `next/font/google` · `next/image` · Node test runner.

**Spec:** `ajey/docs/superpowers/specs/2026-10-05-ajeymarkets-landing-design.md`

All paths below are relative to `ajey/` unless they start with the repo root. Run every command from `ajey/`.

## Global Constraints

- **Next.js 16.3 is not the Next.js you know.** Read the relevant guide in `node_modules/next/dist/docs/` before using a Next API you haven't checked in this plan.
- **New dependencies:** only `gsap`, `@gsap/react` and `lenis`.
- **Colours:** `--night #0d0420`, `--night-2 #1a0838`, `--pink #ff2e88`, `--aqua #00e5ff`, `--sunset #ff8a3d`, `--bull #19d27c`, `--bear #ff3b5c`, `--ink #fff4fb`, `--ink-dim rgba(255,244,251,.72)`.
- **`--bull` and `--bear` are only for the characters and for price direction.**
- **Fonts:** Bungee (chrome headlines, skewed −8°), Mr Dafoe (neon script), Space Grotesk (body), VT323 (VHS details). All load through `next/font/google`.
- **Motion modes:**
  - desktop `(min-width: 900px) and (prefers-reduced-motion: no-preference)`
  - mobile `(max-width: 899px) and (prefers-reduced-motion: no-preference)`
  - reduced `(prefers-reduced-motion: reduce)`
- **Server markup is the final state of every section.** Animations only set start states on the client.
- **Layout order:** Django is always on the left and Porky on the right when they appear together.
- **The character name is `Django (former slave)`, verbatim.**
- **All landing copy lives in `lib/landing/copy.ts`.** X links render only when a handle is set (all empty for now).
- **Honesty:**
  - Never imply the token can be bought.
  - "Hold one token" carries `COMING SOON`.
  - No invented numbers.
  - Footer disclaimer, verbatim: "The AJ 500 is a published reference index. No token, vault or ETF has been issued yet and mainnet deposits are disabled. Memecoins are extremely risky. Nothing here is financial advice."
- **Images:**
  - Landing images are static imports from `public/landing` rendered with `next/image`. The hero uses `priority`.
  - Token icons are plain `<img>` with the same `eslint-disable-next-line @next/next/no-img-element` comment `components/market-terminal.tsx` uses.
- **What must not change:** `next.config.ts` headers and CSP, API routes, `vercel.json`, and the behaviour of the market terminal (only its URL changes to `/app`).
- **Commits:** end every message with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Work happens on the `landing-page` branch.

## Review Focus

1. **`/api/markets` fails, is slow, or returns an error body.** The page keeps the snapshot symbols, shows "prices unavailable", and nothing breaks or shows invented prices.
   - Pinned by: Task 2's `liveFeed` malformed-input tests, and the Task 9 `apidown` browser check.
2. **JavaScript is disabled, or its chunks fail to load after the inline boot script ran.** Every section is still readable, and the hero text appears within about 3s.
   - Pinned by: the `nojs` and `blockedjs` browser checks in Task 5.
3. **Phone width (390px).** No horizontal overflow at any scroll position, and pinned sections don't overlap.
   - Pinned by: the overflow assertions inside the `mobile` check, run from Task 5 onward.
4. **Reduced motion.** No pin spacers, no Lenis, and all content visible in place.
   - Pinned by: the `reduced` check, run from Task 5 onward.
5. **Resizing across the 900px breakpoint mid-session.** The choreography rebuilds with no leftover pin spacers and no hidden hero text.
   - Pinned by: the `resize` check in Task 13.

---

## File Map

| Path | Responsibility |
|---|---|
| `app/(app)/layout.tsx` | **Moved** from `app/layout.tsx`; the app's root layout, imports `../globals.css` |
| `app/(app)/app/page.tsx` | **Moved** from `app/page.tsx`; the market terminal, now at `/app` |
| `app/(landing)/layout.tsx` | Landing root layout: fonts, `landing.css`, Lenis CSS, metadata, motion boot script |
| `app/(landing)/page.tsx` | Server page composing all sections; derives the snapshot feed |
| `app/(landing)/landing.css` | Landing-only tokens, reset, grain and scanline overlays, intro-visibility rules |
| `app/(landing)/opengraph-image.jpg`, `twitter-image.jpg` (+ `.alt.txt`) | Social cards |
| `app/global-not-found.tsx`, `app/not-found.module.css` | Neon 404 for unmatched URLs |
| `next.config.ts` | Adds `experimental.globalNotFound` (nothing else changes) |
| `eslint.config.mjs` | Updates the moved page path in an existing override |
| `lib/landing/market-feed.ts` | Pure: snapshot and live data → ticker rows, top holdings, logos, counts; formatters |
| `lib/landing/tape.ts` | Pure: scroll progress → VHS tape time |
| `lib/landing/copy.ts` | Every landing string, host profiles, social handles |
| `components/landing/gsap.ts` | Registers GSAP plugins once; exports `MQ` motion queries |
| `components/landing/fonts.ts` | `next/font` instances shared by the landing layout and the 404 |
| `components/landing/inline-script.tsx` | Pre-paint inline script helper (from the Next docs) |
| `components/landing/motion-provider.tsx` | Lenis on desktop; ScrollTrigger refresh; reduced-motion switch |
| `components/landing/live-market.tsx` | One `/api/markets` fetch shared through context |
| `components/landing/ui.tsx`, `ui.module.css` | Primitives: Chrome, Neon, Eyebrow, ButtonLink, Face, Bubble, NameTag, SunsetDivider, RetroGrid |
| `components/landing/logo-chip.tsx`, `.module.css` | Token icon with a symbol fallback |
| `components/landing/nav.tsx`, `tape-counter.tsx`, `footer.tsx` (+ modules) | Page chrome |
| `components/landing/ticker.tsx` (+ module) | Live price marquee |
| `components/landing/hero.tsx` (+ module) | 00 Hero |
| `components/landing/problem.tsx`, `slot-machine.tsx` (+ modules) | 01 The problem |
| `components/landing/idea.tsx`, `gold-coins.tsx` (+ modules) | 02 The idea |
| `components/landing/how-it-works.tsx` (+ module) | 03 How it works |
| `components/landing/proof.tsx` (+ module) | 04 The live board |
| `components/landing/hosts.tsx` (+ module) | 05 Meet the hosts |
| `components/landing/lore.tsx` (+ module) | 06 Lore |
| `components/landing/sendoff.tsx` (+ module) | 07 Send-off |
| `tests/landing-feed.test.ts`, `tests/landing-tape.test.ts` | Unit tests |
| `$SCRATCH/landing-verify/verify.mjs` | Browser checks with puppeteer-core and the system Chrome. **Lives outside the repo.** |

`$SCRATCH` is the session scratchpad directory (`C:\Users\wwamb\AppData\Local\Temp\claude\C--Users-wwamb-OneDrive-Desktop-AJEY-Index\4b8cc9d5-635d-49a0-96e7-e45715565994\scratchpad`).

---

### Task 1: Move the terminal to `/app` and give the landing page its own root layout

**Files:**
- Move: `app/layout.tsx` → `app/(app)/layout.tsx`
- Move: `app/page.tsx` → `app/(app)/app/page.tsx`
- Create: `app/(landing)/layout.tsx` (temporary; replaced in Task 4)
- Create: `app/(landing)/page.tsx` (temporary; replaced in Task 4)
- Create: `app/global-not-found.tsx`, `app/not-found.module.css`
- Create: `components/landing/fonts.ts`
- Modify: `next.config.ts`, `eslint.config.mjs`

**Interfaces:**
- Produces: route `/app` (unchanged terminal); route `/` (landing root layout); `fonts.ts` exports `display`, `script`, `body`, `vhs`, `fontVariables: string`.

- [ ] **Step 1: Move the app files with git**

```bash
mkdir -p "app/(app)/app" "app/(landing)"
git mv app/layout.tsx "app/(app)/layout.tsx"
git mv app/page.tsx "app/(app)/app/page.tsx"
```

- [ ] **Step 2: Fix the stylesheet import in the moved layout**

In `app/(app)/layout.tsx`, change `import "./globals.css";` to:

```tsx
import "../globals.css";
```

- [ ] **Step 3: Point the ESLint override at the moved page**

In `eslint.config.mjs`, change `files:["app/page.tsx", "components/onchain.tsx", "components/lending.tsx"]` to:

```js
  {files:["app/(app)/app/page.tsx", "components/onchain.tsx", "components/lending.tsx"], rules:{
```

- [ ] **Step 4: Create the shared fonts module**

`components/landing/fonts.ts`:

```ts
import { Bungee, Mr_Dafoe, Space_Grotesk, VT323 } from "next/font/google";

export const display = Bungee({ weight: "400", subsets: ["latin"], variable: "--font-display", display: "swap" });
export const script = Mr_Dafoe({ weight: "400", subsets: ["latin"], variable: "--font-script", display: "swap" });
export const body = Space_Grotesk({ subsets: ["latin"], variable: "--font-body", display: "swap" });
export const vhs = VT323({ weight: "400", subsets: ["latin"], variable: "--font-vhs", display: "swap" });

export const fontVariables = [display, script, body, vhs].map((font) => font.variable).join(" ");
```

- [ ] **Step 5: Create the temporary landing root layout and page**

`app/(landing)/layout.tsx`:

```tsx
import { fontVariables } from "@/components/landing/fonts";

export default function LandingLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={fontVariables}>
      <body>{children}</body>
    </html>
  );
}
```

`app/(landing)/page.tsx`:

```tsx
export default function LandingPage() {
  return (
    <main>
      <h1>AjeyMarkets</h1>
      {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- /app has its own root layout, so a full page load is required */}
      <a href="/app">Enter app</a>
    </main>
  );
}
```

- [ ] **Step 6: Add the global 404**

`next.config.ts`: add the `experimental` key inside `nextConfig`, directly under `poweredByHeader: false,`. Leave everything else as it is.

```ts
  experimental: { globalNotFound: true },
```

`app/not-found.module.css`:

```css
.page {
  --night: #0d0420;
  --pink: #ff2e88;
  --ink: #fff4fb;
  margin: 0;
  min-height: 100svh;
  display: grid;
  place-items: center;
  background: radial-gradient(80% 60% at 50% 100%, rgba(255, 46, 136, 0.25), transparent 70%), var(--night);
  color: var(--ink);
  font-family: var(--font-body), system-ui, sans-serif;
  text-align: center;
}
.main { display: grid; gap: 1.2rem; justify-items: center; padding: 2rem; }
.osd {
  margin: 0;
  font-family: var(--font-vhs), monospace;
  font-size: 1.5rem;
  letter-spacing: 0.12em;
  text-shadow: 2px 0 rgba(255, 0, 90, 0.8), -2px 0 rgba(0, 229, 255, 0.8);
}
.title {
  margin: 0;
  font-family: var(--font-display), Impact, sans-serif;
  font-weight: 400;
  font-size: clamp(2.6rem, 8vw, 6rem);
  line-height: 0.95;
  transform: skewX(-8deg);
  background: linear-gradient(180deg, #f5fcff 0%, #a6e1ff 45%, #22306c 50%, #ff86cf 55%, #fff4fb 100%);
  -webkit-background-clip: text;
  background-clip: text;
  color: transparent;
  filter: drop-shadow(0 0 0.3em rgba(255, 46, 136, 0.5));
}
.porky { margin: 0; font-size: 1.2rem; }
.porky b { color: #ff3b5c; }
.links { display: flex; gap: 1rem; flex-wrap: wrap; justify-content: center; }
.links a {
  padding: 0.75rem 1.3rem;
  border-radius: 999px;
  color: var(--ink);
  text-decoration: none;
  border: 1px solid rgba(166, 225, 255, 0.55);
  font-weight: 700;
}
.links a:last-child { background: var(--pink); border-color: transparent; box-shadow: 0 0 18px rgba(255, 46, 136, 0.55); }
```

`app/global-not-found.tsx`:

```tsx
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
            {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- crossing root layouts needs a full page load */}
            <a href="/app">Enter app →</a>
          </div>
        </main>
      </body>
    </html>
  );
}
```

- [ ] **Step 7: Check that nothing else referenced the old paths**

Run: `git grep -n "app/page.tsx\|app/layout.tsx" -- . ':!docs/superpowers'`
Expected: no output. If anything turns up, update it to the new path.

- [ ] **Step 8: Typecheck, lint, test, build**

Run: `npm run typecheck && npm run lint && npm test && npm run build`
Expected: all pass. The build route list shows `○ /`, `○ /app` (or `ƒ /app`) and the API routes.

- [ ] **Step 9: Verify the routes on a production server**

```bash
(npx next start -p 3100 > /dev/null 2>&1 &) ; sleep 6
curl -s -o /dev/null -w "/ %{http_code}\n" http://localhost:3100/
curl -s http://localhost:3100/app | grep -o "Connect wallet" | head -1
curl -s -o /dev/null -w "/nope %{http_code}\n" http://localhost:3100/nope
curl -s http://localhost:3100/nope | grep -o "GOT RUGGED" | head -1
curl -s -o /dev/null -w "/api/health %{http_code}\n" http://localhost:3100/api/health
powershell -NoProfile -Command "Get-NetTCPConnection -LocalPort 3100 -State Listen | ForEach-Object { Stop-Process -Id `$_.OwningProcess -Force }"
```

Expected:
```
/ 200
Connect wallet
/nope 404
GOT RUGGED
/api/health 200
```

- [ ] **Step 10: Commit**

```bash
git add -A app components/landing/fonts.ts next.config.ts eslint.config.mjs
git commit -m "Move market terminal to /app and add landing root layout and neon 404" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 2: Pure data shaping: market feed and tape time (TDD)

**Files:**
- Create: `lib/landing/market-feed.ts`, `lib/landing/tape.ts`
- Test: `tests/landing-feed.test.ts`, `tests/landing-tape.test.ts`

**Interfaces:**
- Produces:
  - `type TickerRow = { symbol: string; price: number | null; change24h: number | null }`
  - `type TopHolding = TickerRow & { weight: number }`
  - `type IndexSummary = { id: string; name: string; ticker: string; count: number }`
  - `type LogoItem = { symbol: string; icon: string | null }`
  - `type LandingFeed = { aj500Count: number; indexes: IndexSummary[]; ticker: TickerRow[]; top: TopHolding[]; logos: LogoItem[] }`
  - `type SnapshotLike = { indexes: { id: string; name: string; ticker: string; holdings: { symbol: string; units: number; referencePrice: number }[] }[] }`
  - `snapshotFeed(snapshot: SnapshotLike, limit = 24): LandingFeed`
  - `liveFeed(overview: unknown, fallback: LandingFeed, limit = 24): LandingFeed`. It returns **the same `fallback` object** when the input is unusable; callers rely on that identity.
  - `formatPrice(price: number | null): string | null`
  - `type ChangeDisplay = { text: string; direction: "up" | "down" | "flat" }` and `formatChange(change: number | null): ChangeDisplay | null`
  - `displaySymbol(symbol: string): string`
  - `TAPE_SECONDS = 462` and `tapeTime(progress: number, total = TAPE_SECONDS): string`

- [ ] **Step 1: Write the failing feed tests**

`tests/landing-feed.test.ts`:

```ts
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  displaySymbol,
  formatChange,
  formatPrice,
  liveFeed,
  snapshotFeed,
  type SnapshotLike,
} from "../lib/landing/market-feed.ts";

const snapshot: SnapshotLike = {
  indexes: [
    {
      id: "aj500",
      name: "AJ 500",
      ticker: "AJ500",
      holdings: [
        { symbol: "SMALL", units: 1, referencePrice: 1 },
        { symbol: "BIG", units: 3, referencePrice: 1 },
        { symbol: "MID", units: 2, referencePrice: 1 },
      ],
    },
    { id: "meme20", name: "The Culture 20", ticker: "CULT20", holdings: [{ symbol: "BIG", units: 1, referencePrice: 1 }] },
  ],
};
const fallback = snapshotFeed(snapshot);

function holding(symbol: string, weight: number | null, rebalanceWeight: number, token: Record<string, unknown> | null, value: number | null) {
  return { mint: `mint-${symbol}`, symbol, weight, rebalanceWeight, value, token };
}

test("snapshotFeed ranks AJ 500 holdings by weight and carries no prices", () => {
  assert.equal(fallback.aj500Count, 3);
  assert.deepEqual(fallback.ticker.map((r) => r.symbol), ["BIG", "MID", "SMALL"]);
  assert.ok(fallback.ticker.every((r) => r.price === null && r.change24h === null));
  assert.deepEqual(fallback.indexes.map((i) => [i.ticker, i.count]), [["AJ500", 3], ["CULT20", 1]]);
  assert.equal(fallback.top[0].symbol, "BIG");
  assert.equal(fallback.top[0].weight, 0.5);
  assert.ok(fallback.logos.every((l) => l.icon === null));
});

test("snapshotFeed respects the row limit", () => {
  assert.equal(snapshotFeed(snapshot, 2).ticker.length, 2);
  assert.equal(snapshotFeed(snapshot, 2).top.length, 3);
});

test("liveFeed uses live prices, 24h change and icons, finding the AJ 500 even when it is not first", () => {
  const overview = {
    indexes: [
      { id: "meme20", name: "The Culture 20", ticker: "CULT20", holdings: [holding("A", 1, 1, { symbol: "A", usdPrice: 1 }, 1)] },
      {
        id: "aj500",
        name: "AJ 500",
        ticker: "AJ500",
        holdings: [
          holding("PENGU", 0.3, 0.25, { symbol: "PENGU", usdPrice: 0.00964305, icon: "https://img.example/pengu.png", stats24h: { priceChange: 4.6 } }, 3),
          holding("TRUMP", 0.5, 0.25, { symbol: "TRUMP", usdPrice: 2.05473, stats24h: { priceChange: -1.71 } }, 5),
          holding("BONK", 0.2, 0.5, { symbol: "Bonk", usdPrice: 0.0000039, stats24h: {} }, 2),
        ],
      },
    ],
  };
  const feed = liveFeed(overview, fallback);
  assert.notEqual(feed, fallback);
  assert.equal(feed.aj500Count, 3);
  assert.deepEqual(feed.ticker.map((r) => r.symbol), ["TRUMP", "PENGU", "Bonk"]);
  assert.deepEqual(feed.ticker[0], { symbol: "TRUMP", price: 2.05473, change24h: -1.71 });
  assert.equal(feed.ticker[2].change24h, null);
  assert.deepEqual(feed.logos[1], { symbol: "PENGU", icon: "https://img.example/pengu.png" });
  assert.equal(feed.logos[0].icon, null);
  assert.deepEqual(feed.top[0], { symbol: "TRUMP", weight: 0.5, price: 2.05473, change24h: -1.71 });
  assert.deepEqual(feed.indexes.map((i) => i.ticker), ["CULT20", "AJ500"]);
});

test("liveFeed falls back to rebalance weights and hides prices for missing or stale tokens", () => {
  const overview = {
    indexes: [
      {
        id: "aj500",
        name: "AJ 500",
        ticker: "AJ500",
        holdings: [
          holding("GONE", null, 0.4, null, null),
          holding("STALE", null, 0.1, { symbol: "STALE", usdPrice: 3, stats24h: { priceChange: 9 } }, null),
          holding("OK", null, 0.5, { symbol: "OK", usdPrice: 1.5, stats24h: { priceChange: 0.004 } }, 1.5),
        ],
      },
    ],
  };
  const feed = liveFeed(overview, fallback);
  assert.deepEqual(feed.ticker.map((r) => r.symbol), ["OK", "GONE", "STALE"]);
  assert.deepEqual(feed.ticker[1], { symbol: "GONE", price: null, change24h: null });
  assert.deepEqual(feed.ticker[2], { symbol: "STALE", price: null, change24h: null });
  assert.equal(feed.top[0].weight, 0.5);
});

test("liveFeed returns the fallback object for unusable responses", () => {
  const unusable: unknown[] = [
    null,
    "nope",
    {},
    { error: "Market data unavailable" },
    { indexes: "nope" },
    { indexes: [] },
    { indexes: [{ id: "aj500", name: "AJ 500", ticker: "AJ500", holdings: [] }] },
    { indexes: [{ id: "aj500", name: "AJ 500", ticker: "AJ500", holdings: [{ weight: 1 }] }] },
  ];
  for (const input of unusable) assert.equal(liveFeed(input, fallback), fallback, JSON.stringify(input));
});

test("formatPrice picks sensible precision", () => {
  assert.equal(formatPrice(null), null);
  assert.equal(formatPrice(0), null);
  assert.equal(formatPrice(Number.NaN), null);
  assert.equal(formatPrice(1234.5), "$1,235");
  assert.equal(formatPrice(82.6748), "$82.67");
  assert.equal(formatPrice(0.241319), "$0.2413");
  assert.equal(formatPrice(0.00964305), "$0.00964");
  assert.equal(formatPrice(0.00000394003), "$0.00000394");
});

test("formatChange signs, rounds and classifies", () => {
  assert.equal(formatChange(null), null);
  assert.equal(formatChange(Number.POSITIVE_INFINITY), null);
  assert.deepEqual(formatChange(4.6), { text: "+4.60%", direction: "up" });
  assert.deepEqual(formatChange(-1.714), { text: "−1.71%", direction: "down" });
  assert.deepEqual(formatChange(0.004), { text: "0.00%", direction: "flat" });
  assert.deepEqual(formatChange(-0.004), { text: "0.00%", direction: "flat" });
});

test("displaySymbol trims and truncates long symbols", () => {
  assert.equal(displaySymbol("  WIF "), "WIF");
  assert.equal(displaySymbol("jelly-my-jelly"), "jelly-my-je…");
  assert.equal(displaySymbol("TWELVECHARSX"), "TWELVECHARSX");
});
```

- [ ] **Step 2: Write the failing tape test**

`tests/landing-tape.test.ts`:

```ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { TAPE_SECONDS, tapeTime } from "../lib/landing/tape.ts";

test("tapeTime maps scroll progress onto a 7:42 tape", () => {
  assert.equal(TAPE_SECONDS, 462);
  assert.equal(tapeTime(0), "00:00:00");
  assert.equal(tapeTime(0.5), "00:03:51");
  assert.equal(tapeTime(1), "00:07:42");
});

test("tapeTime clamps out-of-range and invalid progress", () => {
  assert.equal(tapeTime(-1), "00:00:00");
  assert.equal(tapeTime(2), "00:07:42");
  assert.equal(tapeTime(Number.NaN), "00:00:00");
  assert.equal(tapeTime(1, 3725), "01:02:05");
});
```

- [ ] **Step 3: Run the tests to verify they fail**

Run: `npm test`
Expected: FAIL. Both new files report `ERR_MODULE_NOT_FOUND` for `lib/landing/market-feed.ts` and `lib/landing/tape.ts`. The existing 24 tests still pass.

- [ ] **Step 4: Implement `lib/landing/market-feed.ts`**

```ts
// Shapes index data for the landing page. Pure functions only: no React, no fetch.

export type TickerRow = { symbol: string; price: number | null; change24h: number | null };
export type TopHolding = TickerRow & { weight: number };
export type IndexSummary = { id: string; name: string; ticker: string; count: number };
export type LogoItem = { symbol: string; icon: string | null };
export type LandingFeed = {
  aj500Count: number;
  indexes: IndexSummary[];
  ticker: TickerRow[];
  top: TopHolding[];
  logos: LogoItem[];
};

type SnapshotHolding = { symbol: string; units: number; referencePrice: number };
export type SnapshotLike = {
  indexes: { id: string; name: string; ticker: string; holdings: SnapshotHolding[] }[];
};

type Ranked = { symbol: string; weight: number; price: number | null; change24h: number | null; icon: string | null };

const AJ500 = "aj500";
const SYMBOL_MAX = 12;
const TOP = 5;

export function displaySymbol(symbol: string): string {
  const trimmed = symbol.trim();
  return trimmed.length > SYMBOL_MAX ? `${trimmed.slice(0, SYMBOL_MAX - 1)}…` : trimmed;
}

function pickAj500<T extends { id: string }>(indexes: T[]): T | undefined {
  return indexes.find((index) => index.id === AJ500) ?? indexes[0];
}

function shape(count: number, indexes: IndexSummary[], ranked: Ranked[], limit: number): LandingFeed {
  return {
    aj500Count: count,
    indexes,
    ticker: ranked.slice(0, limit).map(({ symbol, price, change24h }) => ({ symbol, price, change24h })),
    top: ranked.slice(0, TOP).map(({ symbol, weight, price, change24h }) => ({ symbol, weight, price, change24h })),
    logos: ranked.slice(0, limit).map(({ symbol, icon }) => ({ symbol, icon })),
  };
}

export function snapshotFeed(snapshot: SnapshotLike, limit = 24): LandingFeed {
  const aj = pickAj500(snapshot.indexes);
  const holdings = aj?.holdings ?? [];
  const total = holdings.reduce((sum, h) => sum + h.units * h.referencePrice, 0);
  const ranked = holdings
    .map((h) => ({
      symbol: displaySymbol(h.symbol),
      weight: total > 0 ? (h.units * h.referencePrice) / total : 0,
      price: null,
      change24h: null,
      icon: null,
    }))
    .sort((a, b) => b.weight - a.weight);
  const indexes = snapshot.indexes.map((i) => ({ id: i.id, name: i.name, ticker: i.ticker, count: i.holdings.length }));
  return shape(holdings.length, indexes, ranked, limit);
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null;
const finite = (value: unknown): number | null => (typeof value === "number" && Number.isFinite(value) ? value : null);
const text = (value: unknown): string | null => (typeof value === "string" && value.trim() ? value : null);

function readHolding(raw: unknown): Ranked | null {
  if (!isRecord(raw)) return null;
  const token = isRecord(raw.token) ? raw.token : null;
  const symbol = text(token?.symbol) ?? text(raw.symbol);
  if (!symbol) return null;
  // valueIndex() sets `value` to null when the token is missing or its price is stale.
  const fresh = finite(raw.value) !== null && token !== null;
  const stats = token && isRecord(token.stats24h) ? token.stats24h : null;
  return {
    symbol: displaySymbol(symbol),
    weight: finite(raw.weight) ?? finite(raw.rebalanceWeight) ?? 0,
    price: fresh && token ? finite(token.usdPrice) : null,
    change24h: fresh ? finite(stats?.priceChange) : null,
    icon: text(token?.icon),
  };
}

export function liveFeed(overview: unknown, fallback: LandingFeed, limit = 24): LandingFeed {
  if (!isRecord(overview) || !Array.isArray(overview.indexes)) return fallback;
  const indexes = overview.indexes.filter(isRecord).flatMap((index) => {
    const id = text(index.id);
    const name = text(index.name);
    const ticker = text(index.ticker);
    if (!id || !name || !ticker || !Array.isArray(index.holdings)) return [];
    return [{ id, name, ticker, holdings: index.holdings as unknown[] }];
  });
  const aj = pickAj500(indexes);
  if (!aj) return fallback;
  const ranked = aj.holdings
    .map(readHolding)
    .filter((h): h is Ranked => h !== null)
    .sort((a, b) => b.weight - a.weight);
  if (ranked.length === 0) return fallback;
  const summaries = indexes.map(({ id, name, ticker, holdings }) => ({ id, name, ticker, count: holdings.length }));
  return shape(aj.holdings.length, summaries, ranked, limit);
}

export function formatPrice(price: number | null): string | null {
  if (price === null || !Number.isFinite(price) || price <= 0) return null;
  if (price >= 1000) return `$${Math.round(price).toLocaleString("en-US")}`;
  if (price >= 1) return `$${price.toFixed(2)}`;
  if (price >= 0.01) return `$${price.toFixed(4)}`;
  const decimals = Math.min(Math.ceil(-Math.log10(price)) + 2, 12);
  return `$${price.toFixed(decimals)}`;
}

export type ChangeDisplay = { text: string; direction: "up" | "down" | "flat" };

export function formatChange(change: number | null): ChangeDisplay | null {
  if (change === null || !Number.isFinite(change)) return null;
  const rounded = Math.round(change * 100) / 100;
  if (rounded === 0) return { text: "0.00%", direction: "flat" };
  return rounded > 0
    ? { text: `+${rounded.toFixed(2)}%`, direction: "up" }
    : { text: `−${Math.abs(rounded).toFixed(2)}%`, direction: "down" };
}
```

- [ ] **Step 5: Implement `lib/landing/tape.ts`**

```ts
/** Length of the pretend VHS tape the whole page plays through: 00:07:42. */
export const TAPE_SECONDS = 462;

export function tapeTime(progress: number, total = TAPE_SECONDS): string {
  const clamped = Number.isFinite(progress) ? Math.min(1, Math.max(0, progress)) : 0;
  const seconds = Math.round(clamped * total);
  const parts = [Math.floor(seconds / 3600), Math.floor((seconds % 3600) / 60), seconds % 60];
  return parts.map((n) => String(n).padStart(2, "0")).join(":");
}
```

- [ ] **Step 6: Run the tests to verify they pass**

Run: `npm test`
Expected: PASS with 34 tests (the 24 existing plus the 10 new), 0 failures.

- [ ] **Step 7: Typecheck and lint**

Run: `npm run typecheck && npm run lint`
Expected: both pass.

- [ ] **Step 8: Commit**

```bash
git add lib/landing/market-feed.ts lib/landing/tape.ts tests/landing-feed.test.ts tests/landing-tape.test.ts
git commit -m "Add tested market feed shaping and tape time for the landing page" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 3: Landing foundation: dependencies, copy, motion engine, live data and UI primitives

**Files:**
- Modify: `package.json`, `package-lock.json` (via npm)
- Create: `lib/landing/copy.ts`
- Create: `components/landing/gsap.ts`, `inline-script.tsx`, `motion-provider.tsx`, `live-market.tsx`
- Create: `components/landing/ui.tsx`, `ui.module.css`, `logo-chip.tsx`, `logo-chip.module.css`

**Interfaces:**
- Consumes: `LandingFeed` and `liveFeed` (Task 2).
- Produces:
  - `copy`, `hosts`, `social`, `type Who = "django" | "porky"`.
  - `gsap`, `ScrollTrigger`, `SplitText`, `useGSAP`, `MQ` (from `components/landing/gsap`).
  - `InlineScript({ html })`.
  - `MotionProvider` (default export).
  - `LiveMarketProvider({ initial, children })` and `useLiveMarket(): { feed: LandingFeed; status: "snapshot" | "live" | "unavailable" }`.
  - UI exports: `cx`, `cssVars`, `chromeSplit`, `Chrome`, `Neon`, `Eyebrow`, `ButtonLink`, `Face`, `Bubble`, `NameTag`, `SunsetDivider`, `RetroGrid`.
  - `LogoChip({ symbol, icon, size })` (default export).

- [ ] **Step 1: Install the three new dependencies**

Run: `npm install gsap@3.15.0 @gsap/react@2.1.2 lenis@1.3.26`
Expected: `package.json` dependencies gain exactly these three entries, and `npm ls gsap @gsap/react lenis` shows them.

- [ ] **Step 2: Create `lib/landing/copy.ts`**

```ts
// Every string on the landing page. Edit freely; components only read from here.

export type Who = "django" | "porky";

/** X handles without "@". An empty handle hides its link. */
export const social = { django: "", porky: "", pod: "" };

type Host = {
  name: string;
  short: string;
  role: string;
  tag: string;
  stats: [label: string, value: number][];
  bio: string;
  quote: string;
  handle: string;
  imageAlt: string;
};

export const hosts = {
  django: {
    name: "Django (former slave)",
    short: "Django",
    role: "THE BULL",
    tag: "BULL",
    stats: [["HOPIUM", 99], ["PATIENCE", 12], ["CONVICTION", 100]],
    bio: "Woke up in Miami in 2020 with no memory and a strong feeling about dog coins. Has never once sold.",
    quote: "Number go up.",
    handle: social.django,
    imageAlt: "Django, an ape in a panama hat, gold aviators and a green bull-print shirt, standing with his hands in his pockets.",
  },
  porky: {
    name: "Porky Peppa",
    short: "Porky",
    role: "THE BEAR",
    tag: "BEAR",
    stats: [["REALISM", 97], ["FUN", 8], ["TOLD-YOU-SO", 100]],
    bio: "Same morning, different beach. Reads the charts, reads the room, and somehow still ends up here.",
    quote: "I've seen this movie before.",
    handle: social.porky,
    imageAlt: "Porky, a pig in a navy cap, tortoiseshell sunglasses, a red Hawaiian shirt and a gold chain, standing with his hands in his pockets.",
  },
} satisfies Record<Who, Host>;

export const copy = {
  meta: {
    title: "AjeyMarkets — Don't pick a meme. Own them all.",
    description: "The whole Solana meme market in one index. Hosted by Django and Porky, live from Miami.",
  },
  nav: {
    links: [
      { href: "#how", label: "How it works" },
      { href: "#board", label: "The board" },
      { href: "#hosts", label: "The hosts" },
      { href: "#lore", label: "Lore" },
    ],
    cta: "Enter app",
  },
  hero: {
    title: "DON'T PICK A MEME.",
    punch: "Own them all.",
    sub: "The whole Solana meme market in one token. Hosted by two guys who really shouldn't be giving advice.",
    primary: "Explore the AJ 500",
    secondary: "Meet the hosts",
    imageAlt: "Django the ape and Porky the pig recording their podcast in deck chairs by an infinity pool at sunset, with the Miami skyline behind them.",
  },
  problem: {
    eyebrow: "EP. 01 — THE PROBLEM",
    title: ["PICKING MEMES", "IS A CASINO."],
    line: "For every runner, a graveyard of rugs.",
    porky: "Bought the top. Again.",
    slotLabel: "A slot machine of meme coins landing on three skulls: rugged.",
    stamp: "RUGGED",
    imageAlt: "Porky slumped in a gaming chair at 3 a.m., staring at a wall of monitors full of crashing red charts.",
  },
  idea: {
    eyebrow: "So Django had an idea…",
    title: "DON'T PICK ONE.",
    punch: "Buy the whole pool.",
    django: "What if we just bought… everything?",
    porky: "…that's actually not stupid.",
    imageAlt: "Django cannonballing into an infinity pool filled with gold coins while Porky watches from a sun lounger, unimpressed.",
  },
  how: {
    eyebrow: "EP. 02 — THE PLAN",
    title: "HOW IT WORKS",
    pick: {
      title: "Pick an index",
      text: "AJ 500 for the whole market. The Culture 20 for the icons. Next Up for the fresh graduates.",
    },
    hold: {
      title: "Hold one token",
      text: "One token. A slice of every meme inside.",
      badge: "COMING SOON",
      porky: "Token's not live yet. Relax.",
    },
    rules: {
      title: "Rules do the rebalancing",
      text: "Dead coins out. New runners in. Every month.",
      note: "Illustration — not real coins.",
    },
    porky: "No vibes. Just rules. Fine.",
  },
  board: {
    eyebrow: "EP. 03 — THE RECEIPTS",
    title: "MEMES. ONE TICKER.",
    topTitle: "Biggest slices right now",
    porky: "Still memes. Still risky. Just less stupid.",
    cta: "See the full AJ 500",
    fine: "Reference index · token not yet issued · prices from Jupiter",
    unavailable: "Live prices are unavailable right now. Showing the published composition.",
  },
  hostsSection: {
    eyebrow: "EP. 04 — THE HOSTS",
    title: "MEET THE HOSTS",
    sub: "Live from Miami. Mostly.",
  },
  lore: {
    eyebrow: "EP. 05 — THE LORE",
    title: "NOBODY KNOWS WHERE THEY CAME FROM.",
    cards: [
      {
        stamps: ["MAR 13 2020 · 06:42", "MAR 13 2020 · 06:57"],
        caption: "Opposite ends of Miami. No memory. No ID. Just vibes.",
        alts: [
          "Django waking up confused on a bench on an empty Ocean Drive at sunrise, a face mask on the ground.",
          "Porky sitting up dazed on a pastel lifeguard tower at sunrise, his cap upside down in the sand.",
        ],
      },
      {
        stamps: ["NOV 2021 · 03:14"],
        caption: "9-to-5 coders. Night-shift degens.",
        alts: ["Django grinning at a green chart and Porky unimpressed at a red one, side by side at a cluttered desk at night."],
      },
      {
        stamps: ["TODAY"],
        caption: "…they sort of made it.",
        alts: ["Django and Porky lounging by the pool with podcast mics, laptops and cigars on a sunny day in Miami."],
      },
    ],
  },
  sendoff: {
    title: "STOP PICKING. START OWNING.",
    primary: "Enter the app",
    x: "Follow the pod on X",
    imageAlt: "Django driving a white 1980s convertible across a Miami causeway at sunset while Porky raises a martini.",
  },
  footer: {
    disclaimer:
      "The AJ 500 is a published reference index. No token, vault or ETF has been issued yet and mainnet deposits are disabled. Memecoins are extremely risky. Nothing here is financial advice.",
    rights: "© 2026 AjeyMarkets",
  },
};
```

- [ ] **Step 3: Create `components/landing/gsap.ts`**

```ts
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { SplitText } from "gsap/SplitText";
import { DrawSVGPlugin } from "gsap/DrawSVGPlugin";
import { useGSAP } from "@gsap/react";

if (typeof window !== "undefined") {
  gsap.registerPlugin(useGSAP, ScrollTrigger, SplitText, DrawSVGPlugin);
}

/**
 * Motion modes. Every animated section implements desktop and mobile;
 * reduced keeps the server-rendered final state untouched.
 */
export const MQ = {
  desktop: "(min-width: 900px) and (prefers-reduced-motion: no-preference)",
  mobile: "(max-width: 899px) and (prefers-reduced-motion: no-preference)",
  reduced: "(prefers-reduced-motion: reduce)",
} as const;

export { gsap, ScrollTrigger, SplitText, useGSAP };
```

- [ ] **Step 4: Create `components/landing/inline-script.tsx`**

```tsx
// Runs while the HTML is parsed on hard loads, before first paint.
// Pattern from node_modules/next/dist/docs/01-app/02-guides/preventing-flash-before-hydration.md
export function InlineScript({ html }: { html: string }) {
  return (
    <script
      type={typeof window === "undefined" ? "text/javascript" : "text/plain"}
      suppressHydrationWarning
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}
```

- [ ] **Step 5: Create `components/landing/motion-provider.tsx`**

```tsx
"use client";
import { useEffect, type ReactNode } from "react";
import Lenis from "lenis";
import { gsap, MQ, ScrollTrigger } from "./gsap";

export default function MotionProvider({ children }: { children: ReactNode }) {
  useEffect(() => {
    const mm = gsap.matchMedia();
    mm.add(MQ.desktop, () => {
      const lenis = new Lenis({ lerp: 0.1, anchors: { offset: -72 } });
      const off = lenis.on("scroll", ScrollTrigger.update);
      const tick = (time: number) => lenis.raf(time * 1000);
      gsap.ticker.add(tick);
      gsap.ticker.lagSmoothing(0);
      return () => {
        off();
        gsap.ticker.remove(tick);
        gsap.ticker.lagSmoothing(500, 33);
        lenis.destroy();
      };
    });
    mm.add(MQ.reduced, () => {
      // The boot script hid intro elements for motion; reduced users must see them.
      document.documentElement.classList.remove("motion-ok");
    });
    const refresh = () => ScrollTrigger.refresh();
    document.fonts?.ready.then(refresh);
    window.addEventListener("load", refresh);
    return () => {
      window.removeEventListener("load", refresh);
      mm.revert();
    };
  }, []);
  return <>{children}</>;
}
```

- [ ] **Step 6: Create `components/landing/live-market.tsx`**

```tsx
"use client";
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { liveFeed, type LandingFeed } from "@/lib/landing/market-feed";

export type MarketStatus = "snapshot" | "live" | "unavailable";
type LiveMarket = { feed: LandingFeed; status: MarketStatus };

const LiveMarketContext = createContext<LiveMarket | null>(null);

export function LiveMarketProvider({ initial, children }: { initial: LandingFeed; children: ReactNode }) {
  const [market, setMarket] = useState<LiveMarket>({ feed: initial, status: "snapshot" });
  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/markets", { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error(`markets ${response.status}`);
        const feed = liveFeed(await response.json(), initial);
        setMarket({ feed, status: feed === initial ? "unavailable" : "live" });
      })
      .catch(() => {
        if (!controller.signal.aborted) setMarket((m) => ({ ...m, status: "unavailable" }));
      });
    return () => controller.abort();
  }, [initial]);
  return <LiveMarketContext.Provider value={market}>{children}</LiveMarketContext.Provider>;
}

export function useLiveMarket(): LiveMarket {
  const market = useContext(LiveMarketContext);
  if (!market) throw new Error("useLiveMarket must be used inside LiveMarketProvider");
  return market;
}
```

- [ ] **Step 7: Create `components/landing/ui.module.css`**

```css
.chrome {
  display: inline-block;
  font-family: var(--font-display), Impact, sans-serif;
  font-weight: 400;
  letter-spacing: 0.01em;
  transform: skewX(-8deg);
  background-image: var(--chrome);
  -webkit-background-clip: text;
  background-clip: text;
  color: transparent;
  -webkit-text-stroke: max(1px, 0.015em) rgba(255, 255, 255, 0.65);
  filter: drop-shadow(0 0.06em 0 #2a0b52) drop-shadow(0 0 0.3em rgba(255, 46, 136, 0.45));
}
/* While SplitText owns the line, each character paints its own chrome (avoids a ghost fill on the parent). */
.isSplit { background-image: none; }
.char {
  background-image: var(--chrome);
  -webkit-background-clip: text;
  background-clip: text;
  color: transparent;
}
.neon {
  display: inline-block;
  font-family: var(--font-script), cursive;
  font-weight: 400;
  color: #ff4fae;
  text-shadow: 0 0 0.04em #fff, 0 0 0.12em var(--pink), 0 0 0.35em var(--pink), 0 0 0.7em rgba(255, 46, 136, 0.55);
}
.eyebrow {
  display: inline-block;
  font-family: var(--font-vhs), monospace;
  font-size: 1.25rem;
  letter-spacing: 0.12em;
  text-transform: uppercase;
  color: var(--aqua);
  text-shadow: 0 0 10px rgba(0, 229, 255, 0.45);
}
.btn {
  display: inline-flex;
  align-items: center;
  gap: 0.5rem;
  min-height: 48px;
  padding: 0 1.4rem;
  border-radius: 999px;
  font-weight: 700;
  font-size: 1rem;
  letter-spacing: 0.01em;
  white-space: nowrap;
  transition: box-shadow 0.25s, transform 0.25s, border-color 0.25s;
}
.primary {
  background: var(--pink);
  color: #fff;
  box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.25), 0 0 18px rgba(255, 46, 136, 0.55);
}
.primary:hover {
  transform: translateY(-1px);
  box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.4), 0 0 32px rgba(255, 46, 136, 0.85);
}
.secondary {
  color: var(--ink);
  border: 1px solid rgba(166, 225, 255, 0.55);
  background: rgba(13, 4, 32, 0.35);
  backdrop-filter: blur(6px);
}
.secondary:hover { border-color: #fff; box-shadow: 0 0 18px rgba(0, 229, 255, 0.35); }
.face {
  position: relative;
  display: inline-block;
  flex: none;
  overflow: hidden;
  border-radius: 50%;
  background: linear-gradient(160deg, #ffd6ec, #c9f4ff);
  box-shadow: 0 0 0 2px currentColor;
}
.faceImg { object-fit: cover; transform: scale(4); }
.bubble {
  display: inline-flex;
  align-items: center;
  gap: 0.7rem;
  max-width: 26rem;
  padding: 0.45rem 1.1rem 0.45rem 0.45rem;
  border-radius: 999px;
  border: 1.5px solid currentColor;
  background: rgba(13, 4, 32, 0.86);
  backdrop-filter: blur(8px);
  box-shadow: 0 8px 30px rgba(0, 0, 0, 0.45), 0 0 18px color-mix(in srgb, currentColor 35%, transparent);
}
.bubble p { color: var(--ink); font-size: 1rem; line-height: 1.35; }
.bubble b { color: currentColor; }
.django { color: var(--bull); }
.porky { color: var(--bear); }
.tag {
  position: absolute;
  display: inline-flex;
  align-items: center;
  gap: 0.5rem;
  padding: 0.3rem 0.7rem 0.3rem 0.35rem;
  border-radius: 6px;
  border: 1px solid rgba(255, 255, 255, 0.18);
  background: rgba(10, 3, 24, 0.86);
  font-family: var(--font-vhs), monospace;
  font-size: clamp(0.95rem, 1.2vw, 1.25rem);
  letter-spacing: 0.06em;
  text-transform: uppercase;
  white-space: nowrap;
  color: var(--ink);
}
.tag i { font-style: normal; padding: 0.02rem 0.45rem; border-radius: 4px; }
.bull { background: var(--bull); color: #04210f; }
.bear { background: var(--bear); color: #2a0008; }
.divider {
  width: min(240px, 50vw);
  height: 26px;
  margin: 0 auto;
  border-radius: 2px;
  background: linear-gradient(180deg, var(--sunset) 0 18%, transparent 18% 32%, #ff5f6d 32% 50%, transparent 50% 62%, var(--pink) 62% 76%, transparent 76% 86%, #b44cff 86%);
  opacity: 0.9;
}
.grid {
  position: absolute;
  left: -50%;
  right: -50%;
  bottom: 0;
  height: 45%;
  pointer-events: none;
  background-image: linear-gradient(rgba(255, 46, 136, 0.75) 1.5px, transparent 1.5px), linear-gradient(90deg, rgba(255, 46, 136, 0.75) 1.5px, transparent 1.5px);
  background-size: 64px 44px;
  transform: perspective(320px) rotateX(62deg);
  transform-origin: bottom center;
  -webkit-mask-image: linear-gradient(0deg, #000 10%, transparent 85%);
  mask-image: linear-gradient(0deg, #000 10%, transparent 85%);
}
```

- [ ] **Step 8: Create `components/landing/ui.tsx`**

```tsx
import Image from "next/image";
import type { AnchorHTMLAttributes, CSSProperties, HTMLAttributes } from "react";
import djangoImg from "@/public/landing/03-django-portrait.jpg";
import porkyImg from "@/public/landing/04-porky-portrait.jpg";
import { hosts, type Who } from "@/lib/landing/copy";
import s from "./ui.module.css";

export function cx(...classes: (string | false | null | undefined)[]): string {
  return classes.filter(Boolean).join(" ");
}

export function cssVars(vars: Record<`--${string}`, string | number>): CSSProperties {
  return vars as unknown as CSSProperties;
}

/** Classes SplitText needs so each split character keeps the chrome fill. */
export const chromeSplit = { split: s.isSplit, char: s.char };

export function Chrome({ className, children, ...rest }: HTMLAttributes<HTMLSpanElement>) {
  return <span className={cx(s.chrome, className)} {...rest}>{children}</span>;
}

export function Neon({ className, children, ...rest }: HTMLAttributes<HTMLSpanElement>) {
  return <span className={cx(s.neon, className)} {...rest}>{children}</span>;
}

export function Eyebrow({ className, children, ...rest }: HTMLAttributes<HTMLSpanElement>) {
  return <span className={cx(s.eyebrow, className)} {...rest}>{children}</span>;
}

type ButtonLinkProps = AnchorHTMLAttributes<HTMLAnchorElement> & { href: string; variant?: "primary" | "secondary" };

/** Plain anchor on purpose: "/" and "/app" use different root layouts, so navigation is a full load. */
export function ButtonLink({ variant = "primary", className, children, ...rest }: ButtonLinkProps) {
  return (
    <a className={cx(s.btn, variant === "primary" ? s.primary : s.secondary, className)} {...rest}>
      {children}
    </a>
  );
}

const FACES = {
  django: { src: djangoImg, focus: "51% 10%" },
  porky: { src: porkyImg, focus: "54% 12%" },
} as const;

export function Face({ who, size = 44 }: { who: Who; size?: number }) {
  const face = FACES[who];
  return (
    <span className={s.face} style={{ width: size, height: size }}>
      <Image src={face.src} alt="" fill sizes={`${size * 4}px`} className={s.faceImg} style={{ objectPosition: face.focus, transformOrigin: face.focus }} />
    </span>
  );
}

export function Bubble({ who, className, children, ...rest }: { who: Who } & HTMLAttributes<HTMLDivElement>) {
  return (
    <div className={cx(s.bubble, s[who], className)} {...rest}>
      <Face who={who} />
      <p>
        <b>{hosts[who].short}:</b> “{children}”
      </p>
    </div>
  );
}

export function NameTag({ who, className, ...rest }: { who: Who } & HTMLAttributes<HTMLSpanElement>) {
  return (
    <span className={cx(s.tag, className)} {...rest}>
      <i className={who === "django" ? s.bull : s.bear}>{hosts[who].tag}</i>
      {hosts[who].name}
    </span>
  );
}

export function SunsetDivider() {
  return <div className={s.divider} aria-hidden="true" />;
}

export function RetroGrid({ className }: { className?: string }) {
  return <div className={cx(s.grid, className)} aria-hidden="true" />;
}
```

- [ ] **Step 9: Create `components/landing/logo-chip.module.css` and `logo-chip.tsx`**

`logo-chip.module.css`:

```css
.logo { flex: none; border-radius: 50%; object-fit: cover; background: #1a0838; box-shadow: 0 0 0 2px rgba(255, 255, 255, 0.15); }
.chip {
  flex: none;
  display: inline-grid;
  place-items: center;
  overflow: hidden;
  border-radius: 50%;
  background: linear-gradient(160deg, #3a1a6e, #1a0838);
  box-shadow: 0 0 0 2px rgba(255, 46, 136, 0.45);
  font-family: var(--font-vhs), monospace;
  font-size: 0.95rem;
  text-transform: uppercase;
  color: #fff;
}
```

`logo-chip.tsx`:

```tsx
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
```

- [ ] **Step 10: Typecheck, lint and test**

Run: `npm run typecheck && npm run lint && npm test`
Expected: all pass. Nothing renders these modules yet; Task 4 wires them in.

- [ ] **Step 11: Commit**

```bash
git add package.json package-lock.json lib/landing/copy.ts components/landing
git commit -m "Add landing copy, GSAP/Lenis motion engine, live market context and UI primitives" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 4: Page shell: real layout, nav, tape counter, footer, and the browser check harness

**Files:**
- Replace: `app/(landing)/layout.tsx`, `app/(landing)/page.tsx`
- Create: `app/(landing)/landing.css`
- Create: `components/landing/nav.tsx`, `nav.module.css`, `tape-counter.tsx`, `tape-counter.module.css`, `footer.tsx`, `footer.module.css`
- Create (outside repo): `$SCRATCH/landing-verify/package.json`, `$SCRATCH/landing-verify/verify.mjs`

**Interfaces:**
- Consumes: Task 3 exports; `snapshotFeed` (Task 2); `tapeTime` (Task 2); `fontVariables` (Task 1).
- Produces:
  - The page composition that later tasks add sections to: a `{/* SECTIONS */}` slot inside `<main id="main">`.
  - Global classes `fx-grain`, `fx-scan`, `skip-link`, `sr-only`.
  - Intro-visibility rules for `[data-intro]` and `[data-cover]`.
  - `verify.mjs` checks: `routes`, `desktop`, `mobile`, `reduced`, `nojs`, `blockedjs`, `apidown`, `resize`.

- [ ] **Step 1: Create `app/(landing)/landing.css`**

```css
:root {
  --night: #0d0420;
  --night-2: #1a0838;
  --pink: #ff2e88;
  --aqua: #00e5ff;
  --sunset: #ff8a3d;
  --bull: #19d27c;
  --bear: #ff3b5c;
  --ink: #fff4fb;
  --ink-dim: rgba(255, 244, 251, 0.72);
  --chrome: linear-gradient(180deg, #f5fcff 0%, #a6e1ff 45%, #22306c 50%, #ff86cf 55%, #fff4fb 100%);
  --gutter: clamp(16px, 4vw, 56px);
}
*,
*::before,
*::after { box-sizing: border-box; }
html { background: var(--night); color-scheme: dark; -webkit-text-size-adjust: 100%; }
@media (prefers-reduced-motion: no-preference) {
  html:not(.lenis) { scroll-behavior: smooth; }
}
body {
  margin: 0;
  min-height: 100svh;
  background: var(--night);
  color: var(--ink);
  font-family: var(--font-body), system-ui, sans-serif;
  font-size: 16px;
  line-height: 1.5;
  -webkit-font-smoothing: antialiased;
  overflow-x: clip;
}
img,
svg { display: block; max-width: 100%; }
a { color: inherit; text-decoration: none; }
h1,
h2,
h3,
p { margin: 0; }
section[id] { scroll-margin-top: 72px; }
:focus-visible { outline: 2px solid var(--pink); outline-offset: 3px; border-radius: 6px; }
.sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  margin: -1px;
  padding: 0;
  overflow: hidden;
  clip: rect(0 0 0 0);
  white-space: nowrap;
  border: 0;
}
.skip-link {
  position: fixed;
  z-index: 100;
  left: 1rem;
  top: -4rem;
  padding: 0.6rem 1rem;
  border-radius: 8px;
  background: var(--pink);
  color: #fff;
  font-weight: 700;
}
.skip-link:focus { top: 1rem; }

/* Hero intro: the boot script adds .motion-ok before paint; GSAP adds .motion-started.
   If scripts never run, a 3s fallback reveals everything. */
html.motion-ok [data-intro] { visibility: hidden; }
html.motion-ok:not(.motion-started) [data-intro] { animation: intro-fallback 0s 3s forwards; }
html.motion-ok [data-cover] { display: flex; }
html.motion-ok:not(.motion-started) [data-cover] { animation: cover-fallback 0s 3s forwards; }
@keyframes intro-fallback { to { visibility: visible; } }
@keyframes cover-fallback { to { visibility: hidden; } }

/* VHS texture over everything. */
.fx-grain,
.fx-scan { position: fixed; inset: 0; z-index: 70; pointer-events: none; }
.fx-scan { background: repeating-linear-gradient(0deg, rgba(0, 0, 0, 0.09) 0 1px, transparent 1px 3px); }
.fx-grain {
  opacity: 0.07;
  background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='160' height='160'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='.9' numOctaves='2' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E");
}
```

- [ ] **Step 2: Replace `app/(landing)/layout.tsx`**

```tsx
import type { Metadata, Viewport } from "next";
import "lenis/dist/lenis.css";
import "./landing.css";
import { fontVariables } from "@/components/landing/fonts";
import { InlineScript } from "@/components/landing/inline-script";
import { copy } from "@/lib/landing/copy";

const site = process.env.NEXT_PUBLIC_SITE_URL ?? "https://ajey-eight.vercel.app";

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
```

- [ ] **Step 3: Create the nav**

`components/landing/nav.module.css`:

```css
.nav {
  position: fixed;
  z-index: 50;
  inset: 0 0 auto 0;
  display: flex;
  align-items: center;
  gap: 1.5rem;
  height: 68px;
  padding: 0 var(--gutter);
  transition: background-color 0.3s, box-shadow 0.3s;
}
.solid {
  background: rgba(13, 4, 32, 0.82);
  backdrop-filter: blur(12px);
  box-shadow: 0 1px 0 rgba(255, 46, 136, 0.35);
}
.logo { display: flex; align-items: baseline; gap: 0.15rem; margin-right: auto; }
.aj { font-size: 1.55rem; }
.mk { font-size: 1.9rem; margin-left: -0.2rem; }
.links { display: flex; gap: 1.6rem; font-size: 0.95rem; }
.links a { opacity: 0.85; transition: opacity 0.2s, color 0.2s; }
.links a:hover { opacity: 1; color: var(--aqua); }
.cta { min-height: 40px; padding: 0 1.1rem; font-size: 0.92rem; }
@media (max-width: 899px) {
  .nav { height: 60px; }
  .links { display: none; }
  .aj { font-size: 1.3rem; }
  .mk { font-size: 1.6rem; }
}
```

`components/landing/nav.tsx`:

```tsx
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
```

- [ ] **Step 4: Create the tape counter**

`components/landing/tape-counter.module.css`:

```css
.tape {
  position: fixed;
  z-index: 45;
  right: var(--gutter);
  bottom: 4.6rem;
  display: flex;
  align-items: center;
  gap: 0.6rem;
  padding: 0.3rem 0.7rem;
  border-radius: 6px;
  border: 1px solid rgba(255, 255, 255, 0.12);
  background: rgba(8, 2, 20, 0.7);
  font-family: var(--font-vhs), monospace;
  font-size: 1.15rem;
  letter-spacing: 0.08em;
  pointer-events: none;
}
.play { color: var(--pink); }
.track { width: 72px; height: 3px; overflow: hidden; border-radius: 2px; background: rgba(255, 255, 255, 0.15); }
.bar { display: block; height: 100%; background: var(--pink); transform: scaleX(0); transform-origin: left; }
@media (max-width: 899px) { .tape { display: none; } }
```

`components/landing/tape-counter.tsx`:

```tsx
"use client";
import { useEffect, useRef } from "react";
import { tapeTime } from "@/lib/landing/tape";
import s from "./tape-counter.module.css";

export default function TapeCounter() {
  const time = useRef<HTMLSpanElement>(null);
  const bar = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    let frame = 0;
    const update = () => {
      frame = 0;
      const max = document.documentElement.scrollHeight - window.innerHeight;
      const progress = max > 0 ? window.scrollY / max : 0;
      if (time.current) time.current.textContent = tapeTime(progress);
      if (bar.current) bar.current.style.transform = `scaleX(${Math.min(1, Math.max(0, progress))})`;
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    schedule();
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    return () => {
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
      cancelAnimationFrame(frame);
    };
  }, []);
  return (
    <div className={s.tape} aria-hidden="true">
      <span className={s.play}>▶</span>
      <span ref={time}>00:00:00</span>
      <span className={s.track}>
        <span ref={bar} className={s.bar} />
      </span>
    </div>
  );
}
```

- [ ] **Step 5: Create the footer**

`components/landing/footer.module.css`:

```css
.footer {
  display: grid;
  gap: 1.2rem;
  padding: 3rem var(--gutter) 6rem;
  border-top: 1px solid rgba(255, 46, 136, 0.3);
  background: linear-gradient(180deg, rgba(26, 8, 56, 0.6), var(--night));
}
.top { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 1.2rem; }
.logo { display: flex; align-items: baseline; gap: 0.15rem; }
.aj { font-size: 1.4rem; }
.mk { font-size: 1.7rem; margin-left: -0.2rem; }
.links { display: flex; flex-wrap: wrap; gap: 1.3rem; font-size: 0.95rem; }
.links a:hover { color: var(--aqua); }
.disclaimer { max-width: 60rem; font-size: 0.85rem; color: var(--ink-dim); }
.rights { font-family: var(--font-vhs), monospace; font-size: 1.05rem; color: var(--ink-dim); letter-spacing: 0.08em; }
```

`components/landing/footer.tsx`:

```tsx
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
          {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- /app has its own root layout, so a full page load is required */}
          <a href="/app">{copy.nav.cta} →</a>
        </nav>
      </div>
      <p className={s.disclaimer}>{copy.footer.disclaimer}</p>
      <p className={s.rights}>{copy.footer.rights}</p>
    </footer>
  );
}
```

- [ ] **Step 6: Replace `app/(landing)/page.tsx` with the shell**

```tsx
import snapshot from "@/data/market-snapshot.json";
import { snapshotFeed } from "@/lib/landing/market-feed";
import MotionProvider from "@/components/landing/motion-provider";
import { LiveMarketProvider } from "@/components/landing/live-market";
import Nav from "@/components/landing/nav";
import TapeCounter from "@/components/landing/tape-counter";
import Footer from "@/components/landing/footer";

export default function LandingPage() {
  const initial = snapshotFeed(snapshot);
  return (
    <MotionProvider>
      <LiveMarketProvider initial={initial}>
        <a className="skip-link" href="#main">
          Skip to content
        </a>
        <Nav />
        <main id="main">{/* SECTIONS */}</main>
        <Footer />
        <TapeCounter />
        <div className="fx-grain" aria-hidden="true" />
        <div className="fx-scan" aria-hidden="true" />
      </LiveMarketProvider>
    </MotionProvider>
  );
}
```

Later tasks replace `{/* SECTIONS */}` cumulatively. After Task 12, `<main id="main">` holds `<Hero />`, `<Problem />`, `<Idea />`, `<SunsetDivider />`, `<HowItWorks />`, `<Proof />`, `<SunsetDivider />`, `<Hosts />`, `<Lore />`, `<SunsetDivider />` and `<SendOff />`, in that order.

- [ ] **Step 7: Create the browser check harness (outside the repo)**

```bash
export SCRATCH="/c/Users/wwamb/AppData/Local/Temp/claude/C--Users-wwamb-OneDrive-Desktop-AJEY-Index/4b8cc9d5-635d-49a0-96e7-e45715565994/scratchpad"
mkdir -p "$SCRATCH/landing-verify" && cd "$SCRATCH/landing-verify" && npm init -y >/dev/null && npm install puppeteer-core@24 --silent && cd -
```

(Every later command that uses `$SCRATCH` needs this same `export` in its shell.)

`$SCRATCH/landing-verify/verify.mjs`:

```js
// Usage: node verify.mjs <baseUrl> <outDir> <check> [check...]
// Env: PINS_DESKTOP / PINS_MOBILE = expected pin-spacer counts (default 5 / 1).
import puppeteer from "puppeteer-core";
import { mkdir } from "node:fs/promises";

const [base, out, ...names] = process.argv.slice(2);
const CHROME = process.env.CHROME ?? "C:/Program Files/Google/Chrome/Application/chrome.exe";
const PINS_DESKTOP = Number(process.env.PINS_DESKTOP ?? 5);
const PINS_MOBILE = Number(process.env.PINS_MOBILE ?? 1);
await mkdir(out, { recursive: true });
const browser = await puppeteer.launch({ executablePath: CHROME, headless: true, args: ["--hide-scrollbars"] });
const failures = [];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
function expect(ok, message) {
  if (!ok) failures.push(message);
  console.log(`${ok ? "PASS" : "FAIL"}  ${message}`);
}
const ignorable = (text) => /Failed to load resource|ERR_ABORTED|net::ERR/.test(text);

async function open({ width = 1440, height = 900, reduced = false, js = true, mobile = false, intercept, path = "/" } = {}) {
  const page = await browser.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => {
    if (m.type() === "error" && !ignorable(m.text())) errors.push(m.text());
  });
  await page.setViewport({ width, height, isMobile: mobile, hasTouch: mobile });
  await page.emulateMediaFeatures([{ name: "prefers-reduced-motion", value: reduced ? "reduce" : "no-preference" }]);
  await page.setJavaScriptEnabled(js);
  if (intercept) {
    await page.setRequestInterception(true);
    page.on("request", (request) => {
      const rule = intercept(request.url());
      if (rule === "abort") request.abort();
      else if (rule) request.respond(rule);
      else request.continue();
    });
  }
  const response = await page.goto(`${base}${path}`, { waitUntil: "networkidle2", timeout: 90000 });
  return { page, errors, response };
}
const visible = (page, selector) =>
  page.$eval(selector, (el) => {
    const cs = getComputedStyle(el);
    const r = el.getBoundingClientRect();
    return cs.visibility !== "hidden" && Number(cs.opacity) > 0.5 && r.width > 0 && r.height > 0;
  }).catch(() => false);
const overflow = (page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
const pins = (page) => page.$$eval(".pin-spacer", (n) => n.length);

async function scrollShots(page, name, steps) {
  const total = await page.evaluate(() => document.documentElement.scrollHeight - innerHeight);
  for (let i = 0; i <= steps; i++) {
    const y = Math.round((total * i) / steps);
    await page.evaluate((top) => window.scrollTo(0, top), y);
    await sleep(900);
    const extra = await overflow(page);
    expect(extra <= 0, `${name}: no horizontal overflow at y=${y} (extra ${extra}px)`);
    await page.screenshot({ path: `${out}/${name}-${String(i).padStart(2, "0")}.png` });
  }
}

const checks = {
  async routes() {
    for (const [path, status, text] of [["/", 200, "AJEY"], ["/app", 200, "Connect wallet"], ["/definitely-not-here", 404, "GOT RUGGED"]]) {
      const { page, response } = await open({ path });
      const body = await page.evaluate(() => document.body.innerText);
      expect(response.status() === status, `routes: ${path} returns ${status} (got ${response.status()})`);
      expect(body.includes(text), `routes: ${path} shows "${text}"`);
      await page.close();
    }
  },
  async desktop() {
    const { page, errors } = await open();
    await sleep(3500);
    expect(await visible(page, "h1"), "desktop: hero headline visible after intro");
    expect((await pins(page)) === PINS_DESKTOP, `desktop: ${PINS_DESKTOP} pinned sections (got ${await pins(page)})`);
    await page.screenshot({ path: `${out}/desktop-hero.png` });
    await scrollShots(page, "desktop", 24);
    expect(errors.length === 0, `desktop: no console errors ${errors.join(" | ")}`);
    await page.close();
  },
  async mobile() {
    const { page, errors } = await open({ width: 390, height: 844, mobile: true });
    await sleep(3000);
    expect(await visible(page, "h1"), "mobile: hero headline visible after intro");
    expect((await pins(page)) === PINS_MOBILE, `mobile: ${PINS_MOBILE} pinned sections (got ${await pins(page)})`);
    await scrollShots(page, "mobile", 28);
    expect(errors.length === 0, `mobile: no console errors ${errors.join(" | ")}`);
    await page.close();
  },
  async reduced() {
    for (const [name, width, height, mobile] of [["reduced-desktop", 1440, 900, false], ["reduced-mobile", 390, 844, true]]) {
      const { page, errors } = await open({ width, height, mobile, reduced: true });
      await sleep(800);
      expect(await visible(page, "h1"), `${name}: hero headline visible immediately`);
      expect((await pins(page)) === 0, `${name}: no pinned sections`);
      expect(!(await page.evaluate(() => document.documentElement.classList.contains("lenis"))), `${name}: Lenis is off`);
      expect((await overflow(page)) <= 0, `${name}: no horizontal overflow`);
      await page.screenshot({ path: `${out}/${name}-full.png`, fullPage: true });
      expect(errors.length === 0, `${name}: no console errors ${errors.join(" | ")}`);
      await page.close();
    }
  },
  async nojs() {
    const { page } = await open({ js: false });
    await sleep(500);
    expect(await visible(page, "h1"), "nojs: hero headline visible without JavaScript");
    await page.screenshot({ path: `${out}/nojs-full.png`, fullPage: true });
    await page.close();
  },
  async blockedjs() {
    const { page } = await open({ intercept: (url) => (url.includes("/_next/static/chunks/") ? "abort" : null) });
    await sleep(3600);
    expect(await visible(page, "h1"), "blockedjs: hero headline revealed by the 3s fallback when chunks fail");
    await page.screenshot({ path: `${out}/blockedjs.png` });
    await page.close();
  },
  async apidown() {
    const { page, errors } = await open({
      intercept: (url) => (url.includes("/api/markets") ? { status: 503, contentType: "application/json", body: '{"error":"Market data unavailable"}' } : null),
    });
    await sleep(2500);
    const text = await page.evaluate(() => document.body.innerText);
    expect(text.includes("prices unavailable"), "apidown: ticker says prices unavailable");
    expect(errors.length === 0, `apidown: no console errors ${errors.join(" | ")}`);
    await page.close();
  },
  async resize() {
    const { page, errors } = await open();
    await sleep(3500);
    await page.setViewport({ width: 800, height: 900 });
    await sleep(1500);
    await page.setViewport({ width: 1440, height: 900 });
    await sleep(1500);
    expect((await pins(page)) === PINS_DESKTOP, `resize: back to ${PINS_DESKTOP} pinned sections (got ${await pins(page)})`);
    expect(await visible(page, "h1"), "resize: hero headline still visible");
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await sleep(1200);
    await page.evaluate(() => window.scrollTo(0, 0));
    await sleep(1500);
    expect(await visible(page, "h1"), "resize: hero headline visible after a full scroll");
    expect((await overflow(page)) <= 0, "resize: no horizontal overflow");
    expect(errors.length === 0, `resize: no console errors ${errors.join(" | ")}`);
    await page.close();
  },
};

for (const name of names) {
  console.log(`\n== ${name}`);
  await checks[name]();
}
await browser.close();
if (failures.length) {
  console.log(`\n${failures.length} failure(s)`);
  process.exit(1);
}
console.log("\nall checks passed");
```

**How later tasks run checks.** Use a production server, because the dev overlay adds noise:

```bash
npm run build && (npx next start -p 3100 > "$SCRATCH/next-3100.log" 2>&1 &) ; sleep 6
node "$SCRATCH/landing-verify/verify.mjs" http://localhost:3100 "$SCRATCH/shots/t5" desktop mobile   # task folder + check names
# when done, stop the server:
powershell -NoProfile -Command "Get-NetTCPConnection -LocalPort 3100 -State Listen | ForEach-Object { Stop-Process -Id `$_.OwningProcess -Force }"
```

- [ ] **Step 8: Typecheck, lint, test, build**

Run: `npm run typecheck && npm run lint && npm test && npm run build`
Expected: all pass.

- [ ] **Step 9: Run the routes check**

Start the production server on 3100 as shown above, then run:
`node "$SCRATCH/landing-verify/verify.mjs" http://localhost:3100 "$SCRATCH/shots/t4" routes`
Expected: six PASS lines, then `all checks passed`. Stop the server.

- [ ] **Step 10: Commit**

```bash
git add "app/(landing)" components/landing
git commit -m "Add landing shell with nav, VHS tape counter, footer and motion boot script" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 5: Hero with intro sequence, name tags and live ticker

**Files:**
- Create: `components/landing/ticker.tsx`, `ticker.module.css`, `hero.tsx`, `hero.module.css`
- Modify: `app/(landing)/page.tsx` (add `<Hero />`)

**Interfaces:**
- Consumes: `useLiveMarket` (Task 3); `formatPrice`, `formatChange` (Task 2); UI primitives (Task 3); `gsap`, `MQ`, `SplitText`, `useGSAP` (Task 3).
- Produces: `<Ticker className?>` (default export) and `<Hero />` (default export). The hero is `section#top` with a single `h1`.

- [ ] **Step 1: Create `components/landing/ticker.module.css`**

```css
.ticker {
  display: flex;
  align-items: center;
  border-top: 1px solid rgba(255, 46, 136, 0.6);
  border-bottom: 1px solid rgba(255, 46, 136, 0.25);
  background: rgba(8, 2, 20, 0.88);
  font-family: var(--font-vhs), monospace;
  font-size: 1.3rem;
  letter-spacing: 0.03em;
}
.note { flex: none; padding: 0 0.9rem; border-right: 1px solid rgba(255, 255, 255, 0.15); color: #ffb3c6; font-size: 1.05rem; }
.viewport {
  flex: 1;
  overflow: hidden;
  -webkit-mask-image: linear-gradient(90deg, transparent, #000 4%, #000 96%, transparent);
  mask-image: linear-gradient(90deg, transparent, #000 4%, #000 96%, transparent);
}
.track { display: flex; width: max-content; animation: marquee 80s linear infinite; }
.viewport:hover .track { animation-play-state: paused; }
.group { display: flex; gap: 2.2rem; padding: 0.7rem 1.1rem; }
.lead { color: var(--aqua); white-space: nowrap; }
.item { display: inline-flex; gap: 0.6rem; white-space: nowrap; }
.item b { font-weight: 400; color: #fff; }
.up { color: var(--bull); }
.down { color: var(--bear); }
.flat { color: var(--ink-dim); }
@keyframes marquee { to { transform: translateX(-50%); } }
@media (prefers-reduced-motion: reduce) {
  .track { animation: none; }
  .viewport { overflow-x: auto; }
  .group[aria-hidden="true"] { display: none; }
}
```

- [ ] **Step 2: Create `components/landing/ticker.tsx`**

```tsx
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
```

- [ ] **Step 3: Create `components/landing/hero.module.css`**

```css
.hero { position: relative; height: 100svh; min-height: 640px; overflow: hidden; isolation: isolate; background: var(--night); }
/* The stage keeps the photo's aspect ratio and covers the viewport, so % positions track the characters. */
.stage { position: absolute; left: 50%; top: 50%; width: max(100%, calc(100svh * 1.7768)); aspect-ratio: 1672 / 941; transform: translate(-50%, -50%); }
.scroll,
.zoom { position: absolute; inset: 0; transform-origin: 50% 55%; }
.photo { object-fit: cover; }
.wash {
  position: absolute;
  inset: 0;
  background: linear-gradient(180deg, rgba(255, 63, 164, 0.28), rgba(255, 138, 61, 0.1) 40%, rgba(60, 10, 120, 0.32));
  mix-blend-mode: soft-light;
}
.tag { z-index: 2; left: calc(var(--x) * 1%); top: calc(var(--y) * 1%); translate: var(--shift) 0; }
.fade {
  position: absolute;
  inset: 0;
  z-index: 1;
  pointer-events: none;
  background: linear-gradient(180deg, rgba(13, 4, 32, 0.6) 0%, transparent 14%, transparent 42%, rgba(13, 4, 32, 0.72) 70%, var(--night) 100%);
}
.grid { z-index: 1; height: 28%; opacity: 0.45; }
.copy { position: absolute; z-index: 3; left: var(--gutter); right: var(--gutter); bottom: calc(68px + 5svh); max-width: 46rem; }
.title { display: grid; justify-items: start; line-height: 0.95; }
.top { font-size: clamp(2.5rem, 6vw, 6.2rem); }
.punch { font-size: clamp(3rem, 7vw, 7.2rem); line-height: 1; margin: -0.12em 0 0 0.25em; }
.sub { margin: 1.1rem 0 1.5rem; max-width: 34rem; font-size: clamp(1.02rem, 1.25vw, 1.22rem); text-shadow: 0 2px 14px rgba(0, 0, 0, 0.7); }
.ctas { display: flex; flex-wrap: wrap; gap: 0.8rem; }
.ticker { position: absolute; z-index: 4; left: 0; right: 0; bottom: 0; }
.cover {
  position: absolute;
  inset: 0;
  z-index: 20;
  display: none;
  align-items: flex-start;
  padding: 5.5rem var(--gutter);
  background: #05010d;
  font-family: var(--font-vhs), monospace;
  font-size: 2rem;
  letter-spacing: 0.1em;
  color: #fff;
  text-shadow: 2px 0 rgba(255, 0, 90, 0.8), -2px 0 rgba(0, 229, 255, 0.8);
}
.cover::after {
  content: "";
  position: absolute;
  inset: 0;
  background: repeating-linear-gradient(180deg, transparent 0 46%, rgba(255, 255, 255, 0.12) 46% 48%, transparent 48% 100%);
  background-size: 100% 220px;
  animation: tracking 0.9s steps(6) infinite;
}
@keyframes tracking { to { background-position: 0 220px; } }
@media (max-aspect-ratio: 5/4) {
  .hero { height: auto; min-height: 0; display: flex; flex-direction: column; padding-top: 60px; }
  .stage { position: relative; left: auto; top: auto; width: 100%; aspect-ratio: 4 / 3; transform: none; overflow: hidden; }
  /* A 4:3 cover crop keeps the middle 75% of the 16:9 photo. */
  .tag { left: calc((var(--x) - 12.5) / 0.75 * 1%); font-size: 0.78rem; }
  .fade { background: linear-gradient(180deg, transparent 72%, var(--night) 100%); }
  .grid { display: none; }
  .copy { position: relative; left: auto; right: auto; bottom: auto; padding: 1.4rem var(--gutter) 1.8rem; }
  .ticker { position: relative; }
}
```

- [ ] **Step 4: Create `components/landing/hero.tsx`**

```tsx
"use client";
import Image from "next/image";
import { useRef } from "react";
import heroImg from "@/public/landing/00-hero-golden-hour.jpg";
import { copy } from "@/lib/landing/copy";
import { gsap, MQ, SplitText, useGSAP } from "./gsap";
import Ticker from "./ticker";
import { ButtonLink, Chrome, NameTag, Neon, RetroGrid, chromeSplit, cssVars } from "./ui";
import s from "./hero.module.css";

// Name-tag anchors in % of the photo. Django's tag grows right from his hat; Porky's grows left from his cap.
const TAGS = [
  { who: "django", x: 15, y: 25, shift: "0%" },
  { who: "porky", x: 87, y: 28, shift: "-100%" },
] as const;

export default function Hero() {
  const root = useRef<HTMLElement>(null);
  useGSAP(
    () => {
      const q = gsap.utils.selector(root);
      const mm = gsap.matchMedia();
      const intro = (short: boolean) => {
        document.documentElement.classList.add("motion-started");
        const title = q("[data-split]")[0] as HTMLElement;
        const split = SplitText.create(title, { type: "chars", tag: "span", charsClass: chromeSplit.char });
        title.classList.add(chromeSplit.split);
        gsap
          .timeline({ defaults: { ease: "power3.out" } })
          .from(q("[data-zoom]"), { scale: 1.1, duration: short ? 1.2 : 1.8, ease: "power2.out" }, 0)
          .to(q("[data-cover]"), { autoAlpha: 0, duration: 0.35 }, short ? 0.15 : 0.5)
          .set(title, { visibility: "inherit" })
          .from(split.chars, { yPercent: 120, rotate: 8, autoAlpha: 0, duration: 0.55, stagger: short ? 0.015 : 0.03, ease: "back.out(2)" })
          .set(q("[data-flicker]"), { visibility: "inherit", opacity: 0 })
          .to(q("[data-flicker]"), { keyframes: { opacity: [0, 1, 0.15, 1, 0.4, 1] }, duration: 0.8, ease: "none" })
          .from(q("[data-tag]"), { autoAlpha: 0, scale: 0.6, duration: 0.4, stagger: 0.12, ease: "back.out(3)" }, "<0.1")
          .from(q("[data-rise]"), { autoAlpha: 0, y: 18, duration: 0.5, stagger: 0.08 }, "<0.1")
          .from(q("[data-ticker]"), { autoAlpha: 0, yPercent: 100, duration: 0.5 }, "<0.15");
        return () => {
          split.revert();
          title.classList.remove(chromeSplit.split);
        };
      };
      mm.add(MQ.desktop, () => {
        const undo = intro(false);
        gsap.to(q("[data-scroll]"), {
          scale: 1.15,
          ease: "none",
          scrollTrigger: { trigger: root.current, start: "top top", end: "bottom top", scrub: true },
        });
        gsap.to(q("[data-copy]"), {
          yPercent: -25,
          autoAlpha: 0,
          ease: "none",
          scrollTrigger: { trigger: root.current, start: "top top", end: "55% top", scrub: true },
        });
        return undo;
      });
      mm.add(MQ.mobile, () => intro(true));
      return () => mm.revert();
    },
    { scope: root },
  );

  return (
    <section ref={root} id="top" className={s.hero} aria-labelledby="hero-title">
      <div className={s.stage}>
        <div className={s.scroll} data-scroll>
          <div className={s.zoom} data-zoom>
            <Image src={heroImg} alt={copy.hero.imageAlt} fill priority placeholder="blur" sizes="100vw" className={s.photo} />
            <div className={s.wash} aria-hidden="true" />
          </div>
        </div>
        {TAGS.map((tag) => (
          <NameTag
            key={tag.who}
            who={tag.who}
            className={s.tag}
            style={cssVars({ "--x": tag.x, "--y": tag.y, "--shift": tag.shift })}
            data-intro
            data-tag
          />
        ))}
      </div>
      <div className={s.fade} aria-hidden="true" />
      <RetroGrid className={s.grid} />
      <div className={s.copy} data-copy>
        <h1 id="hero-title" className={s.title}>
          <Chrome className={s.top} data-intro data-split>
            {copy.hero.title}
          </Chrome>
          <Neon className={s.punch} data-intro data-flicker>
            {copy.hero.punch}
          </Neon>
        </h1>
        <p className={s.sub} data-intro data-rise>
          {copy.hero.sub}
        </p>
        <div className={s.ctas} data-intro data-rise>
          <ButtonLink href="/app">{copy.hero.primary} ↗</ButtonLink>
          <ButtonLink href="#hosts" variant="secondary">
            {copy.hero.secondary} ↓
          </ButtonLink>
        </div>
      </div>
      <div className={s.ticker} data-intro data-ticker>
        <Ticker />
      </div>
      <div className={s.cover} data-cover aria-hidden="true">
        ▶ PLAY
      </div>
    </section>
  );
}
```

- [ ] **Step 5: Add the hero to the page**

In `app/(landing)/page.tsx`, add `import Hero from "@/components/landing/hero";` and replace `{/* SECTIONS */}` with:

```tsx
<Hero />
{/* SECTIONS */}
```

- [ ] **Step 6: Typecheck, lint, test, build**

Run: `npm run typecheck && npm run lint && npm test && npm run build`
Expected: all pass.

- [ ] **Step 7: Run the browser checks (Review Focus 1, 2, 3, 4)**

Start the server on 3100, then run:

```bash
PINS_DESKTOP=0 PINS_MOBILE=0 node "$SCRATCH/landing-verify/verify.mjs" http://localhost:3100 "$SCRATCH/shots/t5" desktop mobile reduced nojs blockedjs apidown
```

Expected: every line PASS, then `all checks passed`.

- [ ] **Step 8: Look at the hero screenshots and tune the name tags**

Open `$SCRATCH/shots/t5/desktop-hero.png`, `mobile-00.png` and `reduced-desktop-full.png`. Check:
- the BULL tag sits just above Django's hat and the BEAR tag just above Porky's cap;
- the headline doesn't cover either face;
- the ticker sits flush at the bottom edge.

If a tag is off, adjust only the `x`/`y` numbers in `TAGS` in `hero.tsx`, then rebuild and re-shoot.

- [ ] **Step 9: Commit**

```bash
git add components/landing "app/(landing)/page.tsx"
git commit -m "Add hero with VHS intro, chrome title, neon punchline, name tags and live ticker" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 6: 01 The problem: Porky's bad night and the slot machine

**Files:**
- Create: `components/landing/slot-machine.tsx`, `slot-machine.module.css`, `problem.tsx`, `problem.module.css`
- Modify: `app/(landing)/page.tsx` (add `<Problem />` after `<Hero />`)

**Interfaces:**
- Consumes: `useLiveMarket`, UI primitives, the gsap module.
- Produces: `<SlotMachine />`, rendered with `data-machine`, `data-reel` (with `data-end`) and `data-stamp` hooks. `<Problem />` is `section#problem`.

- [ ] **Step 1: Create `components/landing/slot-machine.module.css`**

```css
.machine {
  position: relative;
  margin-top: 0.4rem;
  padding: 0.9rem;
  border-radius: 18px;
  background: linear-gradient(180deg, #2a0b52, #12042b);
  box-shadow: 0 0 0 2px rgba(166, 225, 255, 0.5), 0 0 0 6px #1a0838, 0 0 0 7px rgba(255, 46, 136, 0.6), 0 20px 50px rgba(0, 0, 0, 0.55), 0 0 40px rgba(255, 46, 136, 0.25);
}
.reels { display: flex; gap: 0.6rem; }
.window {
  width: clamp(5.2rem, 9vw, 7rem);
  height: 3.4rem;
  overflow: hidden;
  border-radius: 10px;
  background: linear-gradient(180deg, #0b0216, #1d0a3a 50%, #0b0216);
  box-shadow: inset 0 6px 10px rgba(0, 0, 0, 0.7), inset 0 -6px 10px rgba(0, 0, 0, 0.7);
}
.strip { display: flex; flex-direction: column; transform: translateY(var(--end)); }
.cell {
  flex: none;
  display: flex;
  align-items: center;
  justify-content: center;
  height: 3.4rem;
  padding: 0 0.3rem;
  overflow: hidden;
  font-family: var(--font-vhs), monospace;
  font-size: 1.45rem;
  white-space: nowrap;
  text-overflow: ellipsis;
  color: #fff;
}
.skull { width: 1.9rem; height: 1.9rem; color: var(--bear); filter: drop-shadow(0 0 8px rgba(255, 59, 92, 0.8)); }
.stamp {
  position: absolute;
  right: -1.2rem;
  top: -1.1rem;
  padding: 0.15rem 0.7rem;
  border: 3px solid var(--bear);
  border-radius: 8px;
  background: rgba(13, 4, 32, 0.9);
  font-family: var(--font-display), sans-serif;
  font-size: 1.4rem;
  letter-spacing: 0.04em;
  color: var(--bear);
  transform: rotate(-10deg);
  box-shadow: 0 0 18px rgba(255, 59, 92, 0.55);
}
```

- [ ] **Step 2: Create `components/landing/slot-machine.tsx`**

```tsx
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
```

- [ ] **Step 3: Create `components/landing/problem.module.css`**

```css
.section { position: relative; min-height: 100svh; display: flex; align-items: center; overflow: hidden; isolation: isolate; }
.media { position: absolute; inset: 0; z-index: -1; }
.photo { object-fit: cover; object-position: 72% 50%; }
.wash { position: absolute; inset: 0; background: linear-gradient(180deg, rgba(255, 63, 164, 0.2), rgba(60, 10, 120, 0.3)); mix-blend-mode: soft-light; }
.scrim {
  position: absolute;
  inset: 0;
  background:
    linear-gradient(90deg, rgba(13, 4, 32, 0.94) 0%, rgba(13, 4, 32, 0.78) 34%, rgba(13, 4, 32, 0) 62%),
    linear-gradient(180deg, var(--night) 0%, transparent 14%, transparent 86%, var(--night) 100%);
}
.copy { position: relative; display: grid; justify-items: start; gap: 1.1rem; max-width: 40rem; padding: 7rem var(--gutter); }
.title { display: grid; justify-items: start; font-size: clamp(2.3rem, 5.2vw, 5rem); line-height: 1.02; }
.lede { font-size: clamp(1.05rem, 1.3vw, 1.25rem); color: var(--ink-dim); }
@media (max-aspect-ratio: 5/4) {
  .section { display: block; min-height: 0; }
  .media { position: relative; z-index: 0; aspect-ratio: 16 / 9; }
  .scrim { background: linear-gradient(180deg, transparent 55%, var(--night) 100%); }
  .copy { padding: 1.5rem var(--gutter) 4rem; }
}
```

- [ ] **Step 4: Create `components/landing/problem.tsx`**

```tsx
"use client";
import Image from "next/image";
import { useRef } from "react";
import problemImg from "@/public/landing/01-porky-bad-night.jpg";
import { copy } from "@/lib/landing/copy";
import { gsap, MQ, useGSAP } from "./gsap";
import SlotMachine from "./slot-machine";
import { Bubble, Chrome, Eyebrow } from "./ui";
import s from "./problem.module.css";

export default function Problem() {
  const root = useRef<HTMLElement>(null);
  useGSAP(
    () => {
      const q = gsap.utils.selector(root);
      const mm = gsap.matchMedia();
      const build = (tl: gsap.core.Timeline) =>
        tl
          .from(q("[data-line]"), { yPercent: 40, autoAlpha: 0, stagger: 0.15, duration: 0.5 })
          .from(q("[data-machine]"), { autoAlpha: 0, y: 40, duration: 0.4 }, "<0.2")
          .fromTo(
            q("[data-reel]"),
            { yPercent: 0 },
            { yPercent: (_: number, el: Element) => Number((el as HTMLElement).dataset.end), duration: 1.2, stagger: 0.25, ease: "power2.inOut" },
          )
          .from(q("[data-stamp]"), { autoAlpha: 0, scale: 2.2, rotate: -30, duration: 0.3, ease: "back.out(3)" })
          .from(q("[data-bubble]"), { autoAlpha: 0, y: 20, scale: 0.9, duration: 0.3 });
      mm.add(MQ.desktop, () => {
        build(gsap.timeline({ scrollTrigger: { trigger: root.current, start: "top top", end: "+=150%", pin: true, scrub: 0.6 } }));
      });
      mm.add(MQ.mobile, () => {
        build(gsap.timeline({ scrollTrigger: { trigger: root.current, start: "top 65%" } }));
      });
      return () => mm.revert();
    },
    { scope: root },
  );

  return (
    <section ref={root} id="problem" className={s.section} aria-labelledby="problem-title">
      <div className={s.media}>
        <Image src={problemImg} alt={copy.problem.imageAlt} fill placeholder="blur" sizes="100vw" className={s.photo} />
        <div className={s.wash} aria-hidden="true" />
        <div className={s.scrim} aria-hidden="true" />
      </div>
      <div className={s.copy}>
        <Eyebrow>{copy.problem.eyebrow}</Eyebrow>
        <h2 id="problem-title" className={s.title}>
          {copy.problem.title.map((line) => (
            <Chrome key={line} data-line>
              {line}
            </Chrome>
          ))}
        </h2>
        <p className={s.lede}>{copy.problem.line}</p>
        <SlotMachine />
        <Bubble who="porky" data-bubble>
          {copy.problem.porky}
        </Bubble>
      </div>
    </section>
  );
}
```

- [ ] **Step 5: Add `<Problem />` after `<Hero />` in `app/(landing)/page.tsx`** (and its import from `@/components/landing/problem`).

- [ ] **Step 6: Typecheck, lint, test, build**

Run: `npm run typecheck && npm run lint && npm test && npm run build`
Expected: all pass.

- [ ] **Step 7: Browser checks**

```bash
PINS_DESKTOP=1 PINS_MOBILE=0 node "$SCRATCH/landing-verify/verify.mjs" http://localhost:3100 "$SCRATCH/shots/t6" desktop mobile reduced
```

Expected: all PASS. In the desktop scroll shots, find the frames where the problem section is pinned. Confirm:
- the headline is readable over the dark left scrim;
- the reels land on three skulls and the RUGGED stamp shows;
- Porky's bubble appears last.

In `reduced-desktop-full.png`, confirm the slot machine shows skulls and the stamp.

- [ ] **Step 8: Commit**

```bash
git add components/landing "app/(landing)/page.tsx"
git commit -m "Add the problem section with Porky's bad night and the rugged slot machine" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 7: 02 The idea: the cannonball zoom-out and the gold coin burst

**Files:**
- Create: `components/landing/gold-coins.tsx`, `gold-coins.module.css`, `idea.tsx`, `idea.module.css`
- Modify: `app/(landing)/page.tsx` (add `<Idea />` after `<Problem />`)

**Interfaces:**
- Consumes: UI primitives, the gsap module.
- Produces: `<GoldCoins />`, whose coins carry the `data-coin` and `data-layer` hooks. `<Idea />` is `section#idea`.

- [ ] **Step 1: Create `components/landing/gold-coins.module.css`**

```css
.coins { position: absolute; inset: 0; pointer-events: none; }
.coin {
  position: absolute;
  left: calc(var(--x) * 1%);
  top: calc(var(--y) * 1%);
  width: calc(var(--s) * 1vw);
  aspect-ratio: 1;
  margin: calc(var(--s) * -0.5vw) 0 0 calc(var(--s) * -0.5vw);
  border-radius: 50%;
  font-size: calc(var(--s) * 1vw);
  background: radial-gradient(circle at 34% 30%, #fff7c8 0 7%, #ffd84f 20%, #f1aa1f 55%, #a86203 88%);
  box-shadow: inset 0 0 0 0.14em #ffe38a, inset 0 0 0 0.26em #c4820f, 0 0.3em 0.9em rgba(0, 0, 0, 0.45);
}
.coin::after {
  content: "A";
  position: absolute;
  inset: 0;
  display: grid;
  place-items: center;
  font-family: var(--font-display), sans-serif;
  font-size: 0.46em;
  color: #b06d06;
  text-shadow: 0 1px 0 #ffe9a3;
}
.coin[data-layer="2"] { filter: blur(0.4px); opacity: 0.9; }
.coin[data-layer="3"] { filter: blur(1px); opacity: 0.75; }
@media (max-width: 899px) {
  .coin[data-layer="2"],
  .coin[data-layer="3"] { display: none; }
  .coin { width: calc(var(--s) * 2vw); margin: calc(var(--s) * -1vw) 0 0 calc(var(--s) * -1vw); font-size: calc(var(--s) * 2vw); }
}
```

- [ ] **Step 2: Create `components/landing/gold-coins.tsx`**

```tsx
import { cssVars } from "./ui";
import s from "./gold-coins.module.css";

// [x %, y % of the stage, size in vw, layer (1 = front)]. Kept clear of the headline area (upper right).
const COINS: [number, number, number, 1 | 2 | 3][] = [
  [6, 14, 3.4, 1], [15, 80, 4.6, 1], [27, 44, 2.4, 2], [37, 88, 3.6, 1],
  [44, 20, 2.2, 3], [48, 62, 2.8, 2], [57, 92, 4.8, 1], [66, 62, 2.6, 3],
  [71, 54, 2.2, 3], [79, 84, 3.4, 2], [88, 52, 2.8, 2], [94, 70, 4.2, 1],
  [3, 50, 2.6, 2], [31, 7, 2, 3], [52, 40, 1.8, 3], [97, 30, 2.2, 3],
];

export default function GoldCoins() {
  return (
    <div className={s.coins} aria-hidden="true">
      {COINS.map(([x, y, size, layer], i) => (
        <span key={i} className={s.coin} data-coin data-layer={layer} style={cssVars({ "--x": x, "--y": y, "--s": size })} />
      ))}
    </div>
  );
}
```

- [ ] **Step 3: Create `components/landing/idea.module.css`**

```css
.section { position: relative; height: 100svh; min-height: 620px; overflow: hidden; isolation: isolate; }
.stage,
.overlay { position: absolute; left: 50%; top: 50%; width: max(100%, calc(100svh * 1.7768)); aspect-ratio: 1672 / 941; transform: translate(-50%, -50%); }
.stage { overflow: hidden; }
.zoom { position: absolute; inset: 0; transform-origin: 31% 16%; } /* Django's face */
.photo { object-fit: cover; }
.wash { position: absolute; inset: 0; background: linear-gradient(180deg, rgba(255, 63, 164, 0.16), rgba(60, 10, 120, 0.28)); mix-blend-mode: soft-light; }
.fade { position: absolute; inset: 0; pointer-events: none; background: linear-gradient(180deg, var(--night) 0%, transparent 12%, transparent 80%, var(--night) 100%); }
.copy { position: absolute; z-index: 3; right: var(--gutter); top: 13svh; display: grid; justify-items: end; gap: 0.5rem; max-width: 34rem; text-align: right; }
.title { display: grid; justify-items: end; line-height: 1; }
.top { font-size: clamp(2.3rem, 5vw, 5rem); }
.punch { font-size: clamp(2.8rem, 6vw, 6rem); margin-top: -0.1em; }
.overlay { z-index: 4; pointer-events: none; }
.bubble { position: absolute; left: calc(var(--x) * 1%); top: calc(var(--y) * 1%); pointer-events: auto; }
@media (max-aspect-ratio: 5/4) {
  .section { height: auto; min-height: 0; display: flex; flex-direction: column; }
  .stage { position: relative; left: auto; top: auto; width: 100%; aspect-ratio: 16 / 9; transform: none; }
  .fade { display: none; }
  .copy { position: relative; right: auto; top: auto; justify-items: start; padding: 1.5rem var(--gutter) 0; text-align: left; }
  .title { justify-items: start; }
  .overlay { position: relative; left: auto; top: auto; width: auto; aspect-ratio: auto; transform: none; display: grid; justify-items: start; gap: 0.7rem; padding: 1rem var(--gutter) 3.5rem; }
  .bubble { position: static; }
}
```

- [ ] **Step 4: Create `components/landing/idea.tsx`**

```tsx
"use client";
import Image from "next/image";
import { useRef } from "react";
import ideaImg from "@/public/landing/02-coin-pool-cannonball.jpg";
import { copy } from "@/lib/landing/copy";
import { gsap, MQ, useGSAP } from "./gsap";
import GoldCoins from "./gold-coins";
import { Bubble, Chrome, Eyebrow, Neon, cssVars } from "./ui";
import s from "./idea.module.css";

const SPLASH = { x: 30, y: 72 }; // Django's splash, in % of the stage
const BUBBLES = [
  { who: "django", x: 6, y: 64 },
  { who: "porky", x: 55, y: 76 },
] as const;

/** Function-based tween value: the offset from a coin's resting centre back to the splash point. */
function fromSplash(axis: "x" | "y") {
  return (_: number, target: Element) => {
    const coin = target as HTMLElement;
    const layer = coin.parentElement;
    if (!layer) return 0;
    const splash = axis === "x" ? (SPLASH.x / 100) * layer.clientWidth : (SPLASH.y / 100) * layer.clientHeight;
    const centre = axis === "x" ? coin.offsetLeft + coin.offsetWidth / 2 : coin.offsetTop + coin.offsetHeight / 2;
    return splash - centre;
  };
}

export default function Idea() {
  const root = useRef<HTMLElement>(null);
  useGSAP(
    () => {
      const q = gsap.utils.selector(root);
      const mm = gsap.matchMedia();
      const build = (tl: gsap.core.Timeline, fromScale: number) =>
        tl
          .fromTo(q("[data-zoom]"), { scale: fromScale }, { scale: 1, duration: 2, ease: "power2.inOut" }, 0)
          .from(q("[data-coin]"), { x: fromSplash("x"), y: fromSplash("y"), scale: 0, autoAlpha: 0, duration: 1, stagger: 0.03, ease: "power3.out" }, 1.1)
          .from(q("[data-reveal]"), { autoAlpha: 0, y: 30, duration: 0.5, stagger: 0.15 }, 1.4)
          .to(q('[data-coin][data-layer="1"]'), { yPercent: -70, duration: 1, ease: "none" }, 2.1)
          .to(q('[data-coin][data-layer="2"]'), { yPercent: -35, duration: 1, ease: "none" }, 2.1)
          .from(q('[data-bubble="django"]'), { autoAlpha: 0, scale: 0.8, y: 20, duration: 0.35 }, 2.2)
          .from(q('[data-bubble="porky"]'), { autoAlpha: 0, scale: 0.8, y: 20, duration: 0.35 }, 2.5);
      const trigger = (end: string) => ({ trigger: root.current, start: "top top", end, pin: true, scrub: 0.8, invalidateOnRefresh: true });
      mm.add(MQ.desktop, () => {
        build(gsap.timeline({ scrollTrigger: trigger("+=200%") }), 2.4);
      });
      mm.add(MQ.mobile, () => {
        build(gsap.timeline({ scrollTrigger: trigger("+=120%") }), 1.8);
      });
      return () => mm.revert();
    },
    { scope: root },
  );

  return (
    <section ref={root} id="idea" className={s.section} aria-labelledby="idea-title">
      <div className={s.stage}>
        <div className={s.zoom} data-zoom>
          <Image src={ideaImg} alt={copy.idea.imageAlt} fill placeholder="blur" sizes="100vw" className={s.photo} />
          <div className={s.wash} aria-hidden="true" />
        </div>
        <GoldCoins />
      </div>
      <div className={s.fade} aria-hidden="true" />
      <div className={s.copy}>
        <Eyebrow>{copy.idea.eyebrow}</Eyebrow>
        <h2 id="idea-title" className={s.title}>
          <Chrome className={s.top} data-reveal>
            {copy.idea.title}
          </Chrome>
          <Neon className={s.punch} data-reveal>
            {copy.idea.punch}
          </Neon>
        </h2>
      </div>
      <div className={s.overlay}>
        {BUBBLES.map((b) => (
          <Bubble key={b.who} who={b.who} className={s.bubble} style={cssVars({ "--x": b.x, "--y": b.y })} data-bubble={b.who}>
            {copy.idea[b.who]}
          </Bubble>
        ))}
      </div>
    </section>
  );
}
```

- [ ] **Step 5: Add `<Idea />` after `<Problem />` in `app/(landing)/page.tsx`** (and its import).

- [ ] **Step 6: Typecheck, lint, test, build**

Run: `npm run typecheck && npm run lint && npm test && npm run build`
Expected: all pass.

- [ ] **Step 7: Browser checks**

```bash
PINS_DESKTOP=2 PINS_MOBILE=1 node "$SCRATCH/landing-verify/verify.mjs" http://localhost:3100 "$SCRATCH/shots/t7" desktop mobile reduced
```

Expected: all PASS. In the desktop frames for the idea section, check:
- the first pinned frame is zoomed on Django's face;
- later frames show the full pool, with coins bursting from the splash;
- the headline sits in the sky without overlapping coins;
- the bubbles sit near Django (left) and Porky (right).

If the zoom misses Django's face, adjust `.zoom { transform-origin }` in `idea.module.css`. If a bubble is off, adjust `BUBBLES` in `idea.tsx`.

- [ ] **Step 8: Commit**

```bash
git add components/landing "app/(landing)/page.tsx"
git commit -m "Add the idea section with the cannonball zoom-out and gold coin burst" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 8: 03 How it works: three steps with self-drawing arrows

**Files:**
- Create: `components/landing/how-it-works.tsx`, `how-it-works.module.css`
- Modify: `app/(landing)/page.tsx` (add `<SunsetDivider />` and `<HowItWorks />` after `<Idea />`)

**Interfaces:**
- Consumes: `useLiveMarket` (`feed.indexes`, `feed.logos`, `feed.ticker`), `LogoChip`, UI primitives, the gsap module (`DrawSVGPlugin` is registered there).
- Produces: `<HowItWorks />` as `section#how`.

- [ ] **Step 1: Create `components/landing/how-it-works.module.css`**

```css
.section { position: relative; min-height: 100svh; display: grid; align-content: center; gap: 2.5rem; padding: 6rem var(--gutter); }
.head { display: grid; justify-items: center; gap: 0.4rem; text-align: center; }
.title { font-size: clamp(2.2rem, 4.6vw, 4.4rem); }
.steps { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: clamp(1.5rem, 4vw, 4.5rem); }
.step { position: relative; display: grid; align-content: start; gap: 0.7rem; }
.visual {
  position: relative;
  height: 230px;
  display: grid;
  place-items: center;
  border-radius: 20px;
  background: radial-gradient(120% 90% at 50% 0%, rgba(255, 46, 136, 0.16), rgba(26, 8, 56, 0.6) 60%);
  box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.08);
}
.stepTitle { display: flex; flex-wrap: wrap; align-items: center; gap: 0.6rem; font-size: 1.35rem; font-weight: 700; }
.num {
  display: grid;
  place-items: center;
  width: 2rem;
  height: 2rem;
  border-radius: 50%;
  background: var(--pink);
  font-family: var(--font-display), sans-serif;
  font-size: 1rem;
  font-weight: 400;
  box-shadow: 0 0 14px rgba(255, 46, 136, 0.6);
}
.stepText { color: var(--ink-dim); }
.arrow { position: absolute; z-index: 2; top: 95px; right: calc(clamp(1.5rem, 4vw, 4.5rem) * -0.5 - 30px); width: 60px; height: 20px; overflow: visible; }
.arrow path { fill: none; stroke: var(--pink); stroke-width: 4; stroke-linecap: round; stroke-linejoin: round; filter: drop-shadow(0 0 4px rgba(255, 46, 136, 0.8)); }
.fan { position: relative; width: 100%; height: 100%; }
.indexCard {
  position: absolute;
  left: 50%;
  top: 50%;
  width: 8.5rem;
  height: 10.5rem;
  margin: -5.25rem 0 0 -4.25rem;
  display: grid;
  align-content: center;
  justify-items: center;
  gap: 0.25rem;
  padding: 0.6rem;
  border-radius: 14px;
  background: linear-gradient(160deg, #2a0b52, #12042b);
  box-shadow: 0 0 0 1px rgba(166, 225, 255, 0.45), 0 14px 30px rgba(0, 0, 0, 0.5);
  text-align: center;
  transform: translateX(var(--dx)) rotate(var(--r));
}
.indexCard b { font-family: var(--font-display), sans-serif; font-weight: 400; font-size: 1.2rem; color: var(--aqua); }
.indexCard span { font-size: 0.85rem; }
.indexCard small { font-family: var(--font-vhs), monospace; font-size: 1.05rem; color: var(--ink-dim); }
.orbit { --R: 88px; position: relative; width: 210px; height: 210px; perspective: 700px; }
.orbitSlot { position: absolute; left: 50%; top: 50%; width: 40px; height: 40px; margin: -20px 0 0 -20px; transform: rotate(var(--a)) translateY(calc(var(--R) * -1)) rotate(calc(var(--a) * -1)); }
.orbitItem { display: block; }
.coin {
  position: absolute;
  left: 50%;
  top: 50%;
  width: 112px;
  height: 112px;
  margin: -56px 0 0 -56px;
  display: grid;
  place-items: center;
  border-radius: 50%;
  background: var(--chrome);
  box-shadow: inset 0 0 0 4px rgba(255, 255, 255, 0.7), inset 0 0 0 8px rgba(34, 48, 108, 0.6), 0 0 30px rgba(0, 229, 255, 0.45), 0 0 60px rgba(255, 46, 136, 0.35);
}
.coin span { font-family: var(--font-display), sans-serif; font-size: 1.15rem; color: #22306c; text-shadow: 0 1px 0 rgba(255, 255, 255, 0.7); }
.soon { padding: 0.1rem 0.5rem; border: 1px solid var(--pink); border-radius: 6px; font-family: var(--font-vhs), monospace; font-size: 1rem; font-weight: 400; letter-spacing: 0.06em; color: var(--pink); }
.list { list-style: none; margin: 0; padding: 0; width: min(100%, 15rem); display: grid; gap: 0.3rem; }
.row { position: relative; display: flex; align-items: center; justify-content: space-between; padding: 0.2rem 0.7rem; border-radius: 8px; background: rgba(255, 255, 255, 0.05); font-family: var(--font-vhs), monospace; font-size: 1.2rem; }
.row em { font-style: normal; font-size: 0.95rem; letter-spacing: 0.08em; }
.out { color: var(--bear); opacity: 0.6; }
.in { color: var(--bull); box-shadow: inset 0 0 0 1px rgba(25, 210, 124, 0.45); }
.strike { position: absolute; left: 0.5rem; right: 3.2rem; top: 50%; height: 2px; background: var(--bear); transform-origin: left; }
.note { margin-top: 0.4rem; font-size: 0.78rem; color: var(--ink-dim); }
.closing { justify-self: center; }
@media (max-width: 899px) {
  .section { min-height: 0; padding: 4.5rem var(--gutter); }
  .steps { grid-template-columns: 1fr; gap: 3rem; }
  .arrow { display: none; }
}
```

- [ ] **Step 2: Create `components/landing/how-it-works.tsx`**

```tsx
"use client";
import { useRef } from "react";
import { copy } from "@/lib/landing/copy";
import { useLiveMarket } from "./live-market";
import { gsap, MQ, useGSAP } from "./gsap";
import LogoChip from "./logo-chip";
import { Bubble, Chrome, Eyebrow, cssVars, cx } from "./ui";
import s from "./how-it-works.module.css";

const FAN = [-10, 0, 10];
type RowState = "kept" | "out" | "in";

/** Illustrative rebalance: two real top symbols stay, made-up coins leave and arrive. */
function rebalanceRows(kept: string[]): { symbol: string; state: RowState }[] {
  return [
    { symbol: kept[0] ?? "BONK", state: "kept" },
    { symbol: "$GHOST", state: "out" },
    { symbol: kept[1] ?? "WIF", state: "kept" },
    { symbol: "$FRESH", state: "in" },
    { symbol: "$RUGPULL", state: "out" },
    { symbol: "$NEXTUP", state: "in" },
  ];
}

function Arrow({ index }: { index: number }) {
  return (
    <svg className={s.arrow} viewBox="0 0 120 40" aria-hidden="true">
      <path data-arrow={index} d="M4 20 C 40 4, 80 4, 112 20 M100 10 L112 20 L100 30" />
    </svg>
  );
}

export default function HowItWorks() {
  const { feed } = useLiveMarket();
  const root = useRef<HTMLElement>(null);
  const { pick, hold, rules } = copy.how;
  const rows = rebalanceRows(feed.ticker.map((r) => r.symbol));

  useGSAP(
    () => {
      const q = gsap.utils.selector(root);
      const mm = gsap.matchMedia();
      const step = (i: number, tl: gsap.core.Timeline) => {
        tl.from(q(`[data-step="${i}"]`), { autoAlpha: 0, y: 40, duration: 0.4 });
        if (i === 0) tl.from(q("[data-fan]"), { rotation: 0, x: 0, duration: 0.6, stagger: 0.05 }, "<0.15");
        if (i === 1)
          tl.from(q("[data-coin]"), { rotationY: -360, duration: 0.9, ease: "power2.out" }, "<0.1")
            .from(q("[data-orbit]"), { scale: 0, autoAlpha: 0, duration: 0.3, stagger: 0.05, ease: "back.out(2)" }, "<0.1")
            .from(q("[data-soon]"), { autoAlpha: 0, y: 12, duration: 0.3 });
        if (i === 2)
          tl.from(q("[data-strike]"), { scaleX: 0, duration: 0.3, stagger: 0.2 }, "<0.15")
            .from(q('[data-row="in"]'), { autoAlpha: 0, x: 30, duration: 0.3, stagger: 0.2 }, "<0.1");
        return tl;
      };
      mm.add(MQ.desktop, () => {
        const tl = gsap.timeline({ scrollTrigger: { trigger: root.current, start: "top top", end: "+=250%", pin: true, scrub: 0.6 } });
        step(0, tl);
        tl.from(q('[data-arrow="0"]'), { drawSVG: 0, duration: 0.4 });
        step(1, tl);
        tl.from(q('[data-arrow="1"]'), { drawSVG: 0, duration: 0.4 });
        step(2, tl);
        tl.from(q("[data-closing]"), { autoAlpha: 0, y: 16, duration: 0.3 });
      });
      mm.add(MQ.mobile, () => {
        [0, 1, 2].forEach((i) => step(i, gsap.timeline({ scrollTrigger: { trigger: q(`[data-step="${i}"]`)[0], start: "top 78%" } })));
        gsap.from(q("[data-closing]"), { autoAlpha: 0, y: 16, duration: 0.4, scrollTrigger: { trigger: q("[data-closing]")[0], start: "top 88%" } });
      });
      return () => mm.revert();
    },
    { scope: root },
  );

  return (
    <section ref={root} id="how" className={s.section} aria-labelledby="how-title">
      <div className={s.head}>
        <Eyebrow>{copy.how.eyebrow}</Eyebrow>
        <h2 id="how-title">
          <Chrome className={s.title}>{copy.how.title}</Chrome>
        </h2>
      </div>
      <ol className={s.steps}>
        <li className={s.step} data-step="0">
          <div className={s.visual}>
            <div className={s.fan}>
              {feed.indexes.slice(0, 3).map((index, i) => (
                <div key={index.id} className={s.indexCard} data-fan style={cssVars({ "--r": `${FAN[i] ?? 0}deg`, "--dx": `${(i - 1) * 42}%` })}>
                  <b>{index.ticker}</b>
                  <span>{index.name}</span>
                  <small>{index.count} memes</small>
                </div>
              ))}
            </div>
          </div>
          <h3 className={s.stepTitle}>
            <span className={s.num}>1</span>
            {pick.title}
          </h3>
          <p className={s.stepText}>{pick.text}</p>
          <Arrow index={0} />
        </li>
        <li className={s.step} data-step="1">
          <div className={s.visual}>
            <div className={s.orbit}>
              {feed.logos.slice(0, 8).map((logo, i) => (
                <span key={`${logo.symbol}-${i}`} className={s.orbitSlot} style={cssVars({ "--a": `${i * 45}deg` })}>
                  <span className={s.orbitItem} data-orbit>
                    <LogoChip symbol={logo.symbol} icon={logo.icon} size={40} />
                  </span>
                </span>
              ))}
              <div className={s.coin} data-coin>
                <span>AJ500</span>
              </div>
            </div>
          </div>
          <h3 className={s.stepTitle}>
            <span className={s.num}>2</span>
            {hold.title}
            <span className={s.soon}>{hold.badge}</span>
          </h3>
          <p className={s.stepText}>{hold.text}</p>
          <Bubble who="porky" data-soon>
            {hold.porky}
          </Bubble>
          <Arrow index={1} />
        </li>
        <li className={s.step} data-step="2">
          <div className={s.visual}>
            <div>
              <ul className={s.list}>
                {rows.map((row, i) => (
                  <li key={`${row.symbol}-${i}`} className={cx(s.row, row.state !== "kept" && s[row.state])} data-row={row.state}>
                    <span>{row.symbol}</span>
                    {row.state === "out" && (
                      <>
                        <span className={s.strike} data-strike aria-hidden="true" />
                        <em>OUT</em>
                      </>
                    )}
                    {row.state === "in" && <em>NEW</em>}
                  </li>
                ))}
              </ul>
              <p className={s.note}>{rules.note}</p>
            </div>
          </div>
          <h3 className={s.stepTitle}>
            <span className={s.num}>3</span>
            {rules.title}
          </h3>
          <p className={s.stepText}>{rules.text}</p>
        </li>
      </ol>
      <Bubble who="porky" className={s.closing} data-closing>
        {copy.how.porky}
      </Bubble>
    </section>
  );
}
```

- [ ] **Step 3: Add `<SunsetDivider />` then `<HowItWorks />` after `<Idea />` in `app/(landing)/page.tsx`.** Import `SunsetDivider` from `@/components/landing/ui` and `HowItWorks` from `@/components/landing/how-it-works`.

- [ ] **Step 4: Typecheck, lint, test, build**

Run: `npm run typecheck && npm run lint && npm test && npm run build`
Expected: all pass.

- [ ] **Step 5: Browser checks**

```bash
PINS_DESKTOP=3 PINS_MOBILE=1 node "$SCRATCH/landing-verify/verify.mjs" http://localhost:3100 "$SCRATCH/shots/t8" desktop mobile reduced
```

Expected: all PASS. In the desktop frames, check:
- the steps appear one by one;
- each arrow draws between steps;
- the index cards fan out;
- the logos ring the chrome coin, and step 2 shows COMING SOON with Porky's bubble;
- in step 3 the OUT rows are struck through.

In `mobile-*.png`, check that the steps stack with no arrows.

- [ ] **Step 6: Commit**

```bash
git add components/landing "app/(landing)/page.tsx"
git commit -m "Add how-it-works with fanned index cards, token orbit, rebalance list and drawn arrows" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 9: 04 The live board

**Files:**
- Create: `components/landing/proof.tsx`, `proof.module.css`
- Modify: `app/(landing)/page.tsx` (add `<Proof />` after `<HowItWorks />`)

**Interfaces:**
- Consumes: `useLiveMarket`, `formatPrice`, `formatChange`, `LogoChip`, UI primitives, the gsap module (`ScrollTrigger`).
- Produces: `<Proof />` as `section#board`. The count element is `[data-count][data-value]`, keyed by its value.

- [ ] **Step 1: Create `components/landing/proof.module.css`**

```css
.section { position: relative; display: grid; gap: 2.5rem; padding: 7rem 0; overflow: hidden; }
.head { display: grid; justify-items: center; gap: 0.6rem; padding: 0 var(--gutter); text-align: center; }
.title { display: grid; justify-items: center; line-height: 1; }
.count {
  font-family: var(--font-display), sans-serif;
  font-size: clamp(4.5rem, 13vw, 11rem);
  line-height: 0.9;
  font-variant-numeric: tabular-nums;
  color: var(--pink);
  text-shadow: 0 0 0.06em #fff, 0 0 0.2em var(--pink), 0 0 0.5em rgba(255, 46, 136, 0.5);
}
.titleText { margin-top: 0.3rem; font-size: clamp(1.8rem, 4vw, 3.6rem); }
.status { font-size: 0.95rem; color: #ffb3c6; }
.marquees {
  display: grid;
  gap: 1rem;
  -webkit-mask-image: linear-gradient(90deg, transparent, #000 8%, #000 92%, transparent);
  mask-image: linear-gradient(90deg, transparent, #000 8%, #000 92%, transparent);
}
.marquee { overflow: hidden; }
.track { display: flex; width: max-content; }
.group { display: flex; gap: 1.6rem; padding-right: 1.6rem; }
.logoItem {
  display: inline-flex;
  align-items: center;
  gap: 0.6rem;
  padding: 0.45rem 1rem 0.45rem 0.45rem;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.05);
  box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.1);
  font-family: var(--font-vhs), monospace;
  font-size: 1.35rem;
  white-space: nowrap;
}
.board { display: grid; grid-template-columns: minmax(0, 1.4fr) minmax(0, 1fr); align-items: center; gap: 2.5rem; width: min(1100px, 100% - 2 * var(--gutter)); margin: 0 auto; }
.table { width: 100%; border-collapse: collapse; font-size: 1rem; }
.caption { padding-bottom: 0.8rem; text-align: left; font-size: 1.1rem; font-weight: 700; }
.table th,
.table td { padding: 0.7rem 0.6rem; border-bottom: 1px solid rgba(255, 255, 255, 0.08); text-align: right; font-variant-numeric: tabular-nums; }
.table thead th { font-family: var(--font-vhs), monospace; font-weight: 400; font-size: 1.05rem; letter-spacing: 0.08em; color: var(--ink-dim); }
.table thead th:nth-child(2),
.table th[scope="row"] { text-align: left; }
.table td:first-child { width: 2.5rem; color: var(--ink-dim); }
.up { color: var(--bull); }
.down { color: var(--bear); }
.flat { color: var(--ink-dim); }
.side { display: grid; justify-items: start; gap: 1.2rem; }
.fine { font-size: 0.8rem; color: var(--ink-dim); }
@media (max-width: 899px) {
  .section { padding: 5rem 0; }
  .board { grid-template-columns: 1fr; }
  .table th:last-child,
  .table td:last-child { display: none; }
}
```

- [ ] **Step 2: Create `components/landing/proof.tsx`**

```tsx
"use client";
import { useRef } from "react";
import { copy } from "@/lib/landing/copy";
import { formatChange, formatPrice } from "@/lib/landing/market-feed";
import { useLiveMarket } from "./live-market";
import { gsap, MQ, ScrollTrigger, useGSAP } from "./gsap";
import LogoChip from "./logo-chip";
import { Bubble, ButtonLink, Chrome, Eyebrow } from "./ui";
import s from "./proof.module.css";

export default function Proof() {
  const { feed, status } = useLiveMarket();
  const root = useRef<HTMLElement>(null);
  const half = Math.ceil(feed.logos.length / 2);
  const rows = [feed.logos.slice(0, half), feed.logos.slice(half)];

  useGSAP(
    () => {
      const q = gsap.utils.selector(root);
      const mm = gsap.matchMedia();
      const enter = (velocity: boolean) => {
        const count = q("[data-count]")[0] as HTMLElement | undefined;
        const target = Number(count?.dataset.value ?? 0);
        const counter = { v: 0 };
        gsap
          .timeline({ scrollTrigger: { trigger: root.current, start: "top 70%" } })
          .to(counter, {
            v: target,
            duration: 1.4,
            ease: "power2.out",
            onUpdate: () => {
              if (count) count.textContent = Math.round(counter.v).toLocaleString("en-US");
            },
          })
          .from(q("[data-top-row]"), { autoAlpha: 0, x: -24, stagger: 0.07, duration: 0.4 }, 0.3)
          .from(q("[data-bubble]"), { autoAlpha: 0, y: 16, duration: 0.35 }, ">-0.1");
        const loops = q("[data-marquee]").map((track, i) =>
          gsap.fromTo(track, { xPercent: i % 2 ? -50 : 0 }, { xPercent: i % 2 ? 0 : -50, duration: 45, ease: "none", repeat: -1 }),
        );
        if (!velocity) return;
        const speed = { t: 1 };
        const apply = () => loops.forEach((loop) => loop.timeScale(speed.t));
        ScrollTrigger.create({
          trigger: root.current,
          start: "top bottom",
          end: "bottom top",
          onUpdate: (self) => {
            gsap.to(speed, {
              t: 1 + Math.min(Math.abs(self.getVelocity()) / 400, 5),
              duration: 0.2,
              overwrite: true,
              onUpdate: apply,
              onComplete: () => {
                gsap.to(speed, { t: 1, duration: 0.9, overwrite: true, onUpdate: apply });
              },
            });
          },
        });
      };
      mm.add(MQ.desktop, () => enter(true));
      mm.add(MQ.mobile, () => enter(false));
      return () => mm.revert();
    },
    { scope: root },
  );

  return (
    <section ref={root} id="board" className={s.section} aria-labelledby="board-title">
      <div className={s.head}>
        <Eyebrow>{copy.board.eyebrow}</Eyebrow>
        <h2 id="board-title" className={s.title}>
          <span key={feed.aj500Count} className={s.count} data-count data-value={feed.aj500Count}>
            {feed.aj500Count.toLocaleString("en-US")}
          </span>
          <Chrome className={s.titleText}>{copy.board.title}</Chrome>
        </h2>
        {status === "unavailable" && <p className={s.status}>{copy.board.unavailable}</p>}
      </div>
      <div className={s.marquees} aria-hidden="true">
        {rows.map((row, r) => (
          <div key={r} className={s.marquee}>
            <div className={s.track} data-marquee>
              {[0, 1].map((dupe) => (
                <div key={dupe} className={s.group}>
                  {row.map((logo, i) => (
                    <span key={`${logo.symbol}-${i}`} className={s.logoItem}>
                      <LogoChip symbol={logo.symbol} icon={logo.icon} size={52} />
                      <span>{logo.symbol}</span>
                    </span>
                  ))}
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
      <div className={s.board}>
        <table className={s.table}>
          <caption className={s.caption}>{copy.board.topTitle}</caption>
          <thead>
            <tr>
              <th scope="col">#</th>
              <th scope="col">Token</th>
              <th scope="col">Price</th>
              <th scope="col">24h</th>
              <th scope="col">Weight</th>
            </tr>
          </thead>
          <tbody>
            {feed.top.map((row, i) => {
              const change = formatChange(row.change24h);
              return (
                <tr key={`${row.symbol}-${i}`} data-top-row>
                  <td>{i + 1}</td>
                  <th scope="row">{row.symbol}</th>
                  <td>{formatPrice(row.price) ?? "—"}</td>
                  <td className={change ? s[change.direction] : undefined}>{change?.text ?? "—"}</td>
                  <td>{(row.weight * 100).toFixed(2)}%</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <div className={s.side}>
          <Bubble who="porky" data-bubble>
            {copy.board.porky}
          </Bubble>
          <ButtonLink href="/app">{copy.board.cta} →</ButtonLink>
          <p className={s.fine}>{copy.board.fine}</p>
        </div>
      </div>
    </section>
  );
}
```

- [ ] **Step 3: Add `<Proof />` after `<HowItWorks />` in `app/(landing)/page.tsx`** (and its import).

- [ ] **Step 4: Typecheck, lint, test, build**

Run: `npm run typecheck && npm run lint && npm test && npm run build`
Expected: all pass.

- [ ] **Step 5: Browser checks, including Review Focus 1**

```bash
PINS_DESKTOP=3 PINS_MOBILE=1 node "$SCRATCH/landing-verify/verify.mjs" http://localhost:3100 "$SCRATCH/shots/t9" desktop mobile reduced apidown
```

Expected: all PASS. In the desktop frames for the board, check:
- the count has rolled to the live number;
- the logo rows show real token icons once live data loads;
- the top-5 table shows prices and coloured 24h changes.

`apidown` confirms the "unavailable" copy appears and nothing errors.

- [ ] **Step 6: Commit**

```bash
git add components/landing "app/(landing)/page.tsx"
git commit -m "Add the live board with count roll-up, logo marquees and top holdings" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 10: 05 Meet the hosts: holographic trading cards

**Files:**
- Create: `components/landing/hosts.tsx`, `hosts.module.css`
- Modify: `app/(landing)/page.tsx` (add `<SunsetDivider />` and `<Hosts />` after `<Proof />`)

**Interfaces:**
- Consumes: `hosts`, `copy.hostsSection`, UI primitives, the gsap module.
- Produces: `<Hosts />` as `section#hosts` (the hero's "Meet the hosts" button targets it).

- [ ] **Step 1: Create `components/landing/hosts.module.css`**

```css
.section { position: relative; display: grid; justify-items: center; gap: 2.8rem; padding: 7rem var(--gutter); }
.head { display: grid; justify-items: center; gap: 0.4rem; text-align: center; }
.title { font-size: clamp(2.2rem, 4.6vw, 4.4rem); }
.sub { color: var(--ink-dim); }
.cards { display: flex; flex-wrap: wrap; align-items: center; justify-content: center; gap: clamp(1.5rem, 5vw, 5rem); }
.vs {
  font-family: var(--font-display), sans-serif;
  font-size: clamp(2rem, 4vw, 3.4rem);
  transform: skewX(-8deg);
  background: var(--chrome);
  -webkit-background-clip: text;
  background-clip: text;
  color: transparent;
  filter: drop-shadow(0 0 12px rgba(255, 46, 136, 0.6));
}
.card { width: min(400px, 100%); }
.django { --edge: var(--bull); --edge-2: var(--aqua); }
.porky { --edge: var(--bear); --edge-2: var(--pink); }
.tilt {
  position: relative;
  padding: 3px;
  border-radius: 22px;
  background: linear-gradient(160deg, var(--edge), var(--edge-2));
  box-shadow: 0 30px 60px rgba(0, 0, 0, 0.55), 0 0 40px color-mix(in srgb, var(--edge) 35%, transparent);
  transform-style: preserve-3d;
}
.inner { position: relative; overflow: hidden; border-radius: 19px; background: linear-gradient(180deg, #1d0a3a, #0f0424); }
.portrait { position: relative; aspect-ratio: 4 / 5; background: linear-gradient(160deg, #ffd6ec 0%, #ffe7c9 45%, #c9f4ff 100%); }
.photo { object-fit: cover; object-position: 50% 0%; mix-blend-mode: multiply; }
.role {
  position: absolute;
  left: 1rem;
  top: 1rem;
  padding: 0.15rem 0.6rem;
  border-radius: 6px;
  background: var(--edge);
  font-family: var(--font-vhs), monospace;
  font-size: 1.15rem;
  letter-spacing: 0.08em;
  color: #0d0420;
}
.foil {
  position: absolute;
  inset: 0;
  pointer-events: none;
  opacity: 0.35;
  mix-blend-mode: color-dodge;
  background:
    radial-gradient(60% 50% at var(--mx, 30%) var(--my, 20%), rgba(255, 255, 255, 0.55), transparent 70%),
    linear-gradient(115deg, transparent 20%, rgba(255, 46, 136, 0.35) 38%, rgba(0, 229, 255, 0.35) 50%, rgba(255, 216, 79, 0.3) 62%, transparent 80%);
  background-size: 100% 100%, 220% 220%;
  background-position: 0 0, var(--mx, 30%) var(--my, 20%);
  transition: opacity 0.3s;
}
.tilt:hover .foil { opacity: 0.6; }
.body { display: grid; gap: 0.65rem; padding: 1.1rem 1.2rem 1.3rem; }
.name { font-family: var(--font-display), sans-serif; font-weight: 400; font-size: 1.35rem; line-height: 1.1; }
.stats { margin: 0; display: grid; gap: 0.35rem; }
.stat { display: grid; grid-template-columns: 7.5rem 1fr; align-items: center; gap: 0.6rem; font-family: var(--font-vhs), monospace; font-size: 1.1rem; }
.stat dt { letter-spacing: 0.06em; color: var(--ink-dim); }
.stat dd { margin: 0; display: flex; align-items: center; gap: 0.6rem; }
.bar { flex: 1; height: 6px; border-radius: 3px; background: linear-gradient(90deg, var(--edge) var(--v), rgba(255, 255, 255, 0.1) var(--v)); }
.bio { font-size: 0.95rem; color: var(--ink-dim); }
.quote { font-family: var(--font-script), cursive; font-size: 1.7rem; line-height: 1.1; color: var(--edge); }
.x { font-size: 0.9rem; color: var(--aqua); }
@media (max-width: 899px) { .cards { flex-direction: column; } }
```

- [ ] **Step 2: Create `components/landing/hosts.tsx`**

```tsx
"use client";
import Image from "next/image";
import { useRef } from "react";
import djangoImg from "@/public/landing/03-django-portrait.jpg";
import porkyImg from "@/public/landing/04-porky-portrait.jpg";
import { copy, hosts, type Who } from "@/lib/landing/copy";
import { gsap, MQ, useGSAP } from "./gsap";
import { Chrome, Eyebrow, cssVars, cx } from "./ui";
import s from "./hosts.module.css";

const PORTRAITS = { django: djangoImg, porky: porkyImg };

function HostCard({ who }: { who: Who }) {
  const host = hosts[who];
  return (
    <article className={cx(s.card, s[who])} data-card={who} aria-labelledby={`host-${who}`}>
      <div className={s.tilt} data-tilt>
        <div className={s.inner}>
          <div className={s.portrait}>
            <Image src={PORTRAITS[who]} alt={host.imageAlt} fill placeholder="blur" sizes="(min-width: 900px) 400px, 92vw" className={s.photo} />
            <span className={s.role}>{host.role}</span>
          </div>
          <div className={s.body}>
            <h3 id={`host-${who}`} className={s.name}>
              {host.name}
            </h3>
            <dl className={s.stats}>
              {host.stats.map(([label, value]) => (
                <div key={label} className={s.stat}>
                  <dt>{label}</dt>
                  <dd>
                    <span className={s.bar} style={cssVars({ "--v": `${value}%` })} aria-hidden="true" />
                    <span>{value}</span>
                  </dd>
                </div>
              ))}
            </dl>
            <p className={s.bio}>{host.bio}</p>
            <p className={s.quote}>“{host.quote}”</p>
            {host.handle && (
              <a className={s.x} href={`https://x.com/${host.handle}`} target="_blank" rel="noopener noreferrer">
                @{host.handle} on X ↗
              </a>
            )}
          </div>
          <div className={s.foil} aria-hidden="true" />
        </div>
      </div>
    </article>
  );
}

export default function Hosts() {
  const root = useRef<HTMLElement>(null);
  useGSAP(
    () => {
      const q = gsap.utils.selector(root);
      const mm = gsap.matchMedia();
      mm.add(MQ.desktop, () => {
        const enter = { trigger: root.current, start: "top 65%" };
        gsap.from(q('[data-card="django"]'), { x: -140, rotation: -8, autoAlpha: 0, duration: 0.9, ease: "power3.out", scrollTrigger: enter });
        gsap.from(q('[data-card="porky"]'), { x: 140, rotation: 8, autoAlpha: 0, duration: 0.9, ease: "power3.out", scrollTrigger: enter });
        gsap.from(q("[data-vs]"), { scale: 0, autoAlpha: 0, duration: 0.5, delay: 0.5, ease: "back.out(3)", scrollTrigger: enter });
      });
      mm.add(MQ.mobile, () => {
        q("[data-card]").forEach((card) => {
          gsap.from(card, { y: 40, autoAlpha: 0, duration: 0.7, scrollTrigger: { trigger: card, start: "top 82%" } });
        });
      });
      mm.add(`${MQ.desktop} and (hover: hover) and (pointer: fine)`, () => {
        const cleanups = (q("[data-tilt]") as HTMLElement[]).map((el) => {
          gsap.set(el, { transformPerspective: 900 });
          const rotateX = gsap.quickTo(el, "rotationX", { duration: 0.4, ease: "power3" });
          const rotateY = gsap.quickTo(el, "rotationY", { duration: 0.4, ease: "power3" });
          const move = (e: PointerEvent) => {
            const r = el.getBoundingClientRect();
            const px = (e.clientX - r.left) / r.width;
            const py = (e.clientY - r.top) / r.height;
            rotateY((px - 0.5) * 20);
            rotateX((0.5 - py) * 20);
            el.style.setProperty("--mx", `${px * 100}%`);
            el.style.setProperty("--my", `${py * 100}%`);
          };
          const leave = () => {
            rotateX(0);
            rotateY(0);
          };
          el.addEventListener("pointermove", move);
          el.addEventListener("pointerleave", leave);
          return () => {
            el.removeEventListener("pointermove", move);
            el.removeEventListener("pointerleave", leave);
          };
        });
        return () => cleanups.forEach((cleanup) => cleanup());
      });
      return () => mm.revert();
    },
    { scope: root },
  );

  return (
    <section ref={root} id="hosts" className={s.section} aria-labelledby="hosts-title">
      <div className={s.head}>
        <Eyebrow>{copy.hostsSection.eyebrow}</Eyebrow>
        <h2 id="hosts-title">
          <Chrome className={s.title}>{copy.hostsSection.title}</Chrome>
        </h2>
        <p className={s.sub}>{copy.hostsSection.sub}</p>
      </div>
      <div className={s.cards}>
        <HostCard who="django" />
        <span className={s.vs} data-vs aria-hidden="true">
          VS
        </span>
        <HostCard who="porky" />
      </div>
    </section>
  );
}
```

- [ ] **Step 3: Add `<SunsetDivider />` then `<Hosts />` after `<Proof />` in `app/(landing)/page.tsx`** (and its import).

- [ ] **Step 4: Typecheck, lint, test, build**

Run: `npm run typecheck && npm run lint && npm test && npm run build`
Expected: all pass.

- [ ] **Step 5: Browser checks**

```bash
PINS_DESKTOP=3 PINS_MOBILE=1 node "$SCRATCH/landing-verify/verify.mjs" http://localhost:3100 "$SCRATCH/shots/t10" desktop mobile reduced
```

Expected: all PASS. In the desktop frames, check:
- Django's card is on the left (green edge) and Porky's on the right (red edge), with VS between;
- the portraits sit on the pastel backdrop (the grey studio wall multiplied away);
- the stats bars fill to their values;
- on mobile the cards stack.

In the hero screenshots from this run, also check that the bubble avatars (`Face`) are face-centred crops. If they aren't, adjust `FACES.focus` in `ui.tsx`.

- [ ] **Step 6: Commit**

```bash
git add components/landing "app/(landing)/page.tsx"
git commit -m "Add holographic host trading cards for Django and Porky" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 11: 06 Lore: the sideways case file

**Files:**
- Create: `components/landing/lore.tsx`, `lore.module.css`
- Modify: `app/(landing)/page.tsx` (add `<Lore />` after `<Hosts />`)

**Interfaces:**
- Consumes: `copy.lore`, UI primitives, the gsap module.
- Produces: `<Lore />` as `section#lore`.

- [ ] **Step 1: Create `components/landing/lore.module.css`**

```css
.section { position: relative; min-height: 100svh; display: grid; align-content: center; gap: 2.2rem; padding: 4.5rem 0; overflow: hidden; }
.head { display: grid; justify-items: center; gap: 0.4rem; padding: 0 var(--gutter); text-align: center; }
.title { font-size: clamp(1.9rem, 4vw, 3.8rem); text-align: center; }
.viewport { overflow: hidden; }
.track { list-style: none; margin: 0; padding: 1.5rem var(--gutter); display: flex; flex-wrap: wrap; justify-content: center; gap: clamp(2rem, 5vw, 5rem); }
.card { flex: none; transform: rotate(var(--tilt)); }
.polaroid { margin: 0; padding: 14px 14px 18px; border-radius: 4px; background: #f6efe3; box-shadow: 0 24px 50px rgba(0, 0, 0, 0.55), 0 0 0 1px rgba(0, 0, 0, 0.05); }
.photos { display: flex; gap: 10px; }
.photo { position: relative; height: min(46svh, 380px); aspect-ratio: var(--ratio); overflow: hidden; background: #ddd; }
.img { object-fit: cover; }
.stamp {
  position: absolute;
  right: 0.7rem;
  bottom: 0.5rem;
  font-family: var(--font-vhs), monospace;
  font-size: 1.35rem;
  letter-spacing: 0.06em;
  color: #ff9a3c;
  text-shadow: 0 0 6px rgba(255, 120, 40, 0.9);
}
.caption { padding-top: 0.8rem; font-family: var(--font-script), cursive; font-size: 1.9rem; line-height: 1.1; text-align: center; color: #2a1840; }
/* Only the animated desktop mode lays the cards in one long row; everyone else gets a wrapped grid. */
@media (min-width: 900px) and (prefers-reduced-motion: no-preference) {
  :global(html.motion-ok) .track { flex-wrap: nowrap; justify-content: flex-start; width: max-content; }
}
@media (max-width: 899px) {
  .section { min-height: 0; padding: 4.5rem 0; }
  .card { width: 100%; }
  .photo { flex: 1 1 0; min-width: 0; height: auto; }
}
```

- [ ] **Step 2: Create `components/landing/lore.tsx`**

```tsx
"use client";
import Image, { type StaticImageData } from "next/image";
import { useRef } from "react";
import wakesDjango from "@/public/landing/07a-lore-django-wakes.jpg";
import wakesPorky from "@/public/landing/07b-lore-porky-wakes.jpg";
import nightShift from "@/public/landing/08-lore-night-shift.jpg";
import madeIt from "@/public/landing/10-pool-daylight-original.jpg";
import { copy } from "@/lib/landing/copy";
import { gsap, MQ, useGSAP } from "./gsap";
import { Chrome, Eyebrow, cssVars } from "./ui";
import s from "./lore.module.css";

// One entry per copy.lore.cards item, in the same order.
const PHOTOS: { src: StaticImageData; ratio: string }[][] = [
  [{ src: wakesDjango, ratio: "4 / 5" }, { src: wakesPorky, ratio: "4 / 5" }],
  [{ src: nightShift, ratio: "4 / 3" }],
  [{ src: madeIt, ratio: "16 / 9" }],
];
const TILTS = [-3, 2.5, -2];

export default function Lore() {
  const root = useRef<HTMLElement>(null);
  useGSAP(
    () => {
      const q = gsap.utils.selector(root);
      const mm = gsap.matchMedia();
      mm.add(MQ.desktop, () => {
        const track = q("[data-track]")[0] as HTMLElement;
        const distance = () => Math.max(0, track.scrollWidth - document.documentElement.clientWidth);
        const pan = gsap.to(track, {
          x: () => -distance(),
          ease: "none",
          scrollTrigger: { trigger: root.current, start: "top top", end: () => `+=${distance()}`, pin: true, scrub: 1, invalidateOnRefresh: true },
        });
        q("[data-card]").forEach((card, i) => {
          gsap.fromTo(
            card,
            { rotation: TILTS[i] ?? 0 },
            { rotation: 0, ease: "none", scrollTrigger: { trigger: card, containerAnimation: pan, start: "left 85%", end: "center 55%", scrub: true } },
          );
        });
      });
      mm.add(MQ.mobile, () => {
        q("[data-card]").forEach((card) => {
          gsap.from(card, { autoAlpha: 0, y: 40, duration: 0.7, scrollTrigger: { trigger: card, start: "top 82%" } });
        });
      });
      return () => mm.revert();
    },
    { scope: root },
  );

  return (
    <section ref={root} id="lore" className={s.section} aria-labelledby="lore-title">
      <div className={s.head}>
        <Eyebrow>{copy.lore.eyebrow}</Eyebrow>
        <h2 id="lore-title">
          <Chrome className={s.title}>{copy.lore.title}</Chrome>
        </h2>
      </div>
      <div className={s.viewport}>
        <ol className={s.track} data-track>
          {copy.lore.cards.map((card, i) => (
            <li key={card.caption} className={s.card} data-card style={cssVars({ "--tilt": `${TILTS[i] ?? 0}deg` })}>
              <figure className={s.polaroid}>
                <div className={s.photos}>
                  {PHOTOS[i].map((photo, j) => (
                    <div key={j} className={s.photo} style={cssVars({ "--ratio": photo.ratio })}>
                      <Image src={photo.src} alt={card.alts[j] ?? ""} fill placeholder="blur" sizes="(min-width: 900px) 40vw, 90vw" className={s.img} />
                      <span className={s.stamp} aria-hidden="true">
                        {card.stamps[j] ?? card.stamps[0]}
                      </span>
                    </div>
                  ))}
                </div>
                <figcaption className={s.caption}>{card.caption}</figcaption>
              </figure>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
```

- [ ] **Step 3: Add `<Lore />` after `<Hosts />` in `app/(landing)/page.tsx`** (and its import).

- [ ] **Step 4: Typecheck, lint, test, build**

Run: `npm run typecheck && npm run lint && npm test && npm run build`
Expected: all pass.

- [ ] **Step 5: Browser checks**

```bash
PINS_DESKTOP=4 PINS_MOBILE=1 node "$SCRATCH/landing-verify/verify.mjs" http://localhost:3100 "$SCRATCH/shots/t11" desktop mobile reduced
```

Expected: all PASS (including no horizontal overflow, even though the desktop track is wider than the screen). Check:
- the desktop frames show the case file sliding sideways, with cards straightening as they reach the centre;
- the orange date stamps are legible;
- on mobile the cards stack;
- in `reduced-desktop-full.png` all three cards wrap and are fully visible.

- [ ] **Step 6: Commit**

```bash
git add components/landing "app/(landing)/page.tsx"
git commit -m "Add the sideways lore case file with VHS date stamps" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 12: 07 Send-off, social cards and the README

**Files:**
- Create: `components/landing/sendoff.tsx`, `sendoff.module.css`
- Create: `app/(landing)/opengraph-image.jpg`, `opengraph-image.alt.txt`, `twitter-image.jpg`, `twitter-image.alt.txt`
- Modify: `app/(landing)/page.tsx` (add `<SunsetDivider />` and `<SendOff />` after `<Lore />`), `README.md`

**Interfaces:**
- Consumes: `copy.sendoff`, `social`, UI primitives, the gsap module.
- Produces: `<SendOff />` as `section#join`.

- [ ] **Step 1: Create `components/landing/sendoff.module.css`**

```css
.section { position: relative; display: grid; grid-template-rows: minmax(0, 1fr) auto; height: 100svh; min-height: 640px; overflow: hidden; isolation: isolate; }
.media { position: relative; overflow: hidden; }
.pan { position: absolute; inset: 0; transform: scale(1.15); }
.photo { object-fit: cover; object-position: 45% 50%; }
.wash { position: absolute; inset: 0; background: linear-gradient(180deg, rgba(255, 63, 164, 0.12), rgba(60, 10, 120, 0.25)); mix-blend-mode: soft-light; }
.streaks {
  position: absolute;
  inset: 0;
  opacity: 0.35;
  mix-blend-mode: screen;
  background-image: repeating-linear-gradient(90deg, rgba(255, 255, 255, 0.5) 0 140px, transparent 140px 520px);
  background-size: 2400px 100%;
  -webkit-mask-image: repeating-linear-gradient(180deg, transparent 0 37px, #000 37px 39px, transparent 39px 83px), linear-gradient(90deg, transparent 0%, #000 25%, #000 75%, transparent 100%);
  -webkit-mask-composite: source-in;
  mask-image: repeating-linear-gradient(180deg, transparent 0 37px, #000 37px 39px, transparent 39px 83px), linear-gradient(90deg, transparent 0%, #000 25%, #000 75%, transparent 100%);
  mask-composite: intersect;
}
.fade { position: absolute; inset: 0; background: linear-gradient(180deg, var(--night) 0%, transparent 15%, transparent 70%, var(--night) 100%); }
.copy { position: relative; display: grid; justify-items: center; gap: 1.4rem; padding: 1rem var(--gutter) 4.5rem; text-align: center; }
.grid { z-index: -1; height: 100%; opacity: 0.5; }
.title { font-size: clamp(2.2rem, 5.4vw, 5.4rem); }
/* Two-layer fill: a white sweep band (animated) over the chrome. Higher specificity than .chrome. */
.copy [data-shine] {
  background-image: linear-gradient(100deg, transparent 42%, rgba(255, 255, 255, 0.95) 50%, transparent 58%), var(--chrome);
  background-size: 300% 100%, 100% 100%;
  background-repeat: no-repeat;
  background-position: 100% 0%, 0% 0%;
}
.ctas { display: flex; flex-wrap: wrap; justify-content: center; gap: 0.8rem; }
@media (max-width: 899px), (max-aspect-ratio: 5/4) {
  .section { display: block; height: auto; min-height: 0; }
  .media { aspect-ratio: 16 / 10; }
  .copy { padding: 1.5rem var(--gutter) 4rem; }
}
```

- [ ] **Step 2: Create `components/landing/sendoff.tsx`**

```tsx
"use client";
import Image from "next/image";
import { useRef } from "react";
import carImg from "@/public/landing/09-sendoff-convertible.jpg";
import { copy, social } from "@/lib/landing/copy";
import { gsap, MQ, useGSAP } from "./gsap";
import { ButtonLink, Chrome, RetroGrid } from "./ui";
import s from "./sendoff.module.css";

export default function SendOff() {
  const root = useRef<HTMLElement>(null);
  useGSAP(
    () => {
      const q = gsap.utils.selector(root);
      const mm = gsap.matchMedia();
      const shine = () =>
        gsap.fromTo(q("[data-shine]"), { backgroundPosition: "100% 0%, 0% 0%" }, { backgroundPosition: "0% 0%, 0% 0%", duration: 1.1, ease: "power2.inOut" });
      mm.add(MQ.desktop, () => {
        gsap
          .timeline({ scrollTrigger: { trigger: root.current, start: "top top", end: "+=150%", pin: true, scrub: 0.8 } })
          .fromTo(q("[data-pan]"), { xPercent: 6 }, { xPercent: -6, ease: "none", duration: 1 }, 0)
          .fromTo(q("[data-streaks]"), { backgroundPositionX: "0px" }, { backgroundPositionX: "-2400px", ease: "none", duration: 1 }, 0)
          .from(q("[data-rise]"), { autoAlpha: 0, y: 30, stagger: 0.1, duration: 0.3 }, 0.45)
          .add(shine(), 0.7);
      });
      mm.add(MQ.mobile, () => {
        gsap
          .timeline({ scrollTrigger: { trigger: q("[data-copy]")[0], start: "top 80%" } })
          .from(q("[data-rise]"), { autoAlpha: 0, y: 24, stagger: 0.1, duration: 0.5 })
          .add(shine(), 0.2);
      });
      return () => mm.revert();
    },
    { scope: root },
  );

  return (
    <section ref={root} id="join" className={s.section} aria-labelledby="join-title">
      <div className={s.media}>
        <div className={s.pan} data-pan>
          <Image src={carImg} alt={copy.sendoff.imageAlt} fill placeholder="blur" sizes="100vw" className={s.photo} />
        </div>
        <div className={s.wash} aria-hidden="true" />
        <div className={s.streaks} data-streaks aria-hidden="true" />
        <div className={s.fade} aria-hidden="true" />
      </div>
      <div className={s.copy} data-copy>
        <RetroGrid className={s.grid} />
        <h2 id="join-title" data-rise>
          <Chrome className={s.title} data-shine>
            {copy.sendoff.title}
          </Chrome>
        </h2>
        <div className={s.ctas} data-rise>
          <ButtonLink href="/app">{copy.sendoff.primary} →</ButtonLink>
          {social.pod && (
            <ButtonLink href={`https://x.com/${social.pod}`} variant="secondary" target="_blank" rel="noopener noreferrer">
              {copy.sendoff.x} ↗
            </ButtonLink>
          )}
        </div>
      </div>
    </section>
  );
}
```

- [ ] **Step 3: Add `<SunsetDivider />` then `<SendOff />` after `<Lore />` in `app/(landing)/page.tsx`** (and its import), and remove the `{/* SECTIONS */}` marker.

- [ ] **Step 4: Generate the social cards from the hero**

```bash
node -e 'const sharp=require("sharp");sharp("public/landing/00-hero-golden-hour.jpg").resize(1200,630,{fit:"cover",position:"centre"}).jpeg({quality:86,mozjpeg:true}).toFile("app/(landing)/opengraph-image.jpg").then(i=>console.log(i.width,i.height))'
cp "app/(landing)/opengraph-image.jpg" "app/(landing)/twitter-image.jpg"
printf "Django the ape and Porky the pig hosting their podcast poolside in Miami at sunset." > "app/(landing)/opengraph-image.alt.txt"
cp "app/(landing)/opengraph-image.alt.txt" "app/(landing)/twitter-image.alt.txt"
```

Expected output: `1200 630`.

- [ ] **Step 5: Update the README**

In `README.md`, replace the line `Open http://localhost:5173. Next.js 16 / React 19 / TypeScript / Anchor 0.31.1. Vercel project root: \`ajey\` in the parent repository.` with:

```markdown
Open http://localhost:5173 for the AjeyMarkets landing page and http://localhost:5173/app for the market terminal. Next.js 16 / React 19 / TypeScript / Anchor 0.31.1. Vercel project root: `ajey` in the parent repository.

The landing page lives in `app/(landing)` and `components/landing` (GSAP ScrollTrigger + Lenis). All of its copy is in `lib/landing/copy.ts`, and its images are in `public/landing` (see `docs/brand/image-shot-list.md`).
```

- [ ] **Step 6: Typecheck, lint, test, build**

Run: `npm run typecheck && npm run lint && npm test && npm run build`
Expected: all pass.

- [ ] **Step 7: Check the social card is wired up**

With the server on 3100, run:
`curl -s http://localhost:3100/ | grep -o 'og:image" content="[^"]*' | head -1`
Expected: a URL ending in `/opengraph-image.jpg` (or with a hash query).

- [ ] **Step 8: Browser checks**

```bash
node "$SCRATCH/landing-verify/verify.mjs" http://localhost:3100 "$SCRATCH/shots/t12" desktop mobile reduced
```

Expected: all PASS with the default pin counts (5 desktop, 1 mobile). In the send-off frames, check:
- the photo pans while streaks sweep;
- the title gets a white shine;
- "Enter the app" is visible;
- no "Follow the pod on X" button appears, because the handle is empty.

- [ ] **Step 9: Commit**

```bash
git add components/landing "app/(landing)" README.md
git commit -m "Add the send-off section, social cards and README routes" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 13: Full verification and polish pass

**Files:**
- Modify (only if a check or the visual review finds a defect): the component or module that owns the defect.

**Interfaces:**
- Consumes: everything.

- [ ] **Step 1: Run every project check from a clean build**

Run: `npm run typecheck && npm run lint && npm test && npm run build`
Expected: all pass; 34 tests.

- [ ] **Step 2: Run the full browser suite (Review Focus 1–5)**

Start the server on 3100, then run:

```bash
node "$SCRATCH/landing-verify/verify.mjs" http://localhost:3100 "$SCRATCH/shots/final" routes desktop mobile reduced nojs blockedjs apidown resize
```

Expected: every line PASS, then `all checks passed`.

- [ ] **Step 3: Review every screenshot against the spec**

Go through `$SCRATCH/shots/final` in order. For each section, confirm:
1. **Colour discipline:** green and red appear only on Django, Porky and price changes.
2. **Layout order:** Django is always left and Porky right.
3. **Legibility:** no text sits over a busy part of a photo without a scrim.
4. **Honesty:** "COMING SOON" is present, the footer disclaimer is verbatim, and no X links show.
5. **Phones:** in the mobile frames, nothing is cut off at the sides, and buttons are at least 44px tall.
6. **Reduced and no-JS:** the full-page shots read top to bottom as a complete static page.

Fix any defect in its owning file, rebuild, and re-run only the affected checks.

- [ ] **Step 4: Confirm the terminal at `/app` is unchanged**

Run: `curl -s http://localhost:3100/app | grep -o "My portfolio\|Lend &amp; borrow\|Sandbox" | sort -u`
Expected: all three nav labels print. That shows the terminal renders under `/app` exactly as before.

- [ ] **Step 5: Stop the server and commit any fixes**

```bash
git add -A components/landing "app/(landing)" lib/landing
git commit -m "Polish landing page after full verification pass" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

(Skip the commit if Step 3 found nothing to change.)

- [ ] **Step 6: Report**

Summarise for the user:
- the branch and its commits;
- the check results (unit test count and browser checks passed);
- the best four screenshots: desktop hero, idea mid-zoom, hosts, and mobile hero;
- the open items: X handles, image resolution, and brand logos in the photos.
