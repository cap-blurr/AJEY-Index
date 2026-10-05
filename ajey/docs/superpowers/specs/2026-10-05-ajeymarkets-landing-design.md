# AjeyMarkets landing page — design spec

- **Date:** 2026-10-05
- **Owner:** the user (client/UI). porkytheblack owns the contracts, which this work does not touch.
- **Status:** approved in conversation, section by section. This document records the design for review before the build plan is written.

## 1. Goal

Build a striking, highly visual landing page for AjeyMarkets that grabs a memecoin trader's attention within seconds and leaves them with a clear picture of the product:

> **Who:** two mysterious memecoin-trading mascots in Miami, Django (the bull) and Porky (the bear), who host a podcast-style show.
> **What:** one index of Solana memes (the AJ 500, Culture 20 and Next Up) instead of picking single coins.
> **Why:** picking memes is a casino; the basket keeps the fun of the meme market and removes the risk of one coin wiping you out.
> **Next step:** explore the live AJ 500 in the app.

The page should use few words and lots of imagery, with one idea per screen like pcha.ai. The look is 80s Miami Vice. Marketing and distribution come first.

### Success criteria
1. Someone seeing the hero for the first time can say what AjeyMarkets is ("a meme index fund thing with an ape and a pig") within about 5 seconds.
2. Every section works as a standalone screenshot that's worth sharing on X.
3. The page never claims the product is live when it isn't (see §3).
4. Desktop and phone layouts both feel deliberate. Reduced-motion users get a complete, static version of the page.
5. `npm run lint`, `npm run typecheck`, `npm test` and `npm run build` all pass.

## 2. Context

- **App:** Next.js 16.3 (webpack) with React 19 and Tailwind v4 in `ajey/`, hosted on Vercel.
  - Today `/` is a single client component (`app/page.tsx`, about 1,400 lines) with view tabs. Its default view is the market terminal.
  - The app's styles live in `app/globals.css` (about 4,000 lines). It includes element-level rules such as `body` and `button`.
- **Live data:** `GET /api/markets` returns the market overview: index holdings with live Jupiter tokens (symbol, `usdPrice`, `stats24h.priceChange`, `icon`, `mcap`), plus `eligibleCount`. `data/market-snapshot.json` is the committed AJ 500, Culture 20 and Next Up composition.
- **Security headers:** `next.config.ts` sets a CSP. Same-origin `fetch` is allowed, `img-src https:` allows Jupiter token icons, inline styles are allowed (GSAP needs this), and self-hosted fonts are allowed.
- **Images:** the shoot is already done and lives in `public/landing/`. The prompts are in `docs/brand/image-shot-list.md`.

| File | Use |
|---|---|
| `00-hero-golden-hour.jpg` (1672×941) | Hero |
| `01-porky-bad-night.jpg` (1376×768) | The problem |
| `02-coin-pool-cannonball.jpg` (1672×941) | The idea |
| `03-django-portrait.jpg` (1122×1402) | Host card and bubble avatar |
| `04-porky-portrait.jpg` (1122×1402) | Host card and bubble avatar |
| `07a-lore-django-wakes.jpg` (768×1376) | Lore |
| `07b-lore-porky-wakes.jpg` (922×1152) | Lore |
| `08-lore-night-shift.jpg` (1448×1086) | Lore |
| `09-sendoff-convertible.jpg` (1916×821) | Send-off |
| `10-pool-daylight-original.jpg` (1672×941) | Lore ending ("they sort of made it") |

## 3. Honesty constraints (non-negotiable)

- The AJ 500 is currently a **published reference index**. No token, vault or ETF has been issued, and mainnet deposits are disabled.
  - The page may show the index and its live prices.
  - It must not suggest that anyone can buy the token today.
  - "Hold one token" is labelled **coming soon**.
- No promised returns and no invented statistics. The only numbers shown are live or snapshot data (constituent counts, prices, 24h changes).
- Porky carries the honesty in character, and the footer states it plainly.

## 4. Brand

### Characters
| | Django (former slave) | Porky Peppa |
|---|---|---|
| Role | The Bull | The Bear |
| Colour | Bull green `#19d27c` (green shirt) | Bear red `#ff3b5c` (red shirt) |
| Position when together | Left | Right |
| Voice | Hype, hopium, "number go up" | Deadpan realist; he delivers the risk lines |

The full character name "Django (former slave)" is used deliberately. This is the user's informed decision.

### Visual tokens
| Token | Value | Use |
|---|---|---|
| `--night` | `#0d0420` | Page background (never pure black) |
| `--night-2` | `#1a0838` | Raised surfaces |
| `--pink` | `#ff2e88` | Primary accent, CTA, neon script |
| `--aqua` | `#00e5ff` | Secondary glow, rim highlights |
| `--sunset` | `#ff8a3d` | Sun motifs, gradients |
| `--bull` | `#19d27c` | Django, price up. **Only** these uses. |
| `--bear` | `#ff3b5c` | Porky, price down. **Only** these uses. |
| `--ink` | `#fff4fb` | Text |
| `--ink-dim` | `rgba(255,244,251,.72)` | Secondary text |

### Type (via `next/font/google`, self-hosted)
| Font | Role |
|---|---|
| **Bungee** | Chrome headlines, skewed −8°. Chrome gradient fill (`#f5fcff → #a6e1ff → #22306c → #ff86cf → #fff4fb`), a hairline white stroke, an indigo drop and a pink glow. |
| **Mr Dafoe** | Neon script punchlines, `--pink` with layered glow. |
| **Space Grotesk** | Body text and UI. |
| **VT323** | VHS details: ticker, tape counter, date stamps, name tags. |

### Logo
A **AJEY** chrome wordmark followed by a ***Markets*** neon script.

### Textures (global, subtle)
- An SVG film-grain overlay at about 6% opacity.
- Scanlines (`repeating-linear-gradient`) at about 8% opacity.
- Neither may reduce text contrast below WCAG AA.

### Photo treatment
Every photo gets the same light sunset wash: a `soft-light` gradient from pink to orange to indigo at roughly 25–35%. Each photo also fades into `--night` at the edges that meet the page. This makes the separate generations read as one shoot.

### Reusable pieces
| Piece | Description |
|---|---|
| Primary button | Hot-pink neon pill whose glow grows on hover |
| Secondary button | Thin chrome outline |
| Podcast bubble | Round face crop of Django or Porky plus a speech pill, green-edged for Django and red-edged for Porky |
| Name tag | TV caption with a BULL or BEAR chip, in VT323 |
| Holographic trading card | Hosts section |
| Case-file card | Lore: polaroid style, slight tilt, VHS date stamp |
| Ticker strip | Dark band with pink rules and VT323 prices |
| Sunset-stripe divider | Between major sections |
| Neon retro-grid floor | Under the hero and the send-off |

## 5. Page structure and copy

All copy lives in `lib/landing/copy.ts`. The strings below are the initial values.

**Nav:**
- Logo on the left.
- Links: How it works · The board · The hosts · Lore.
- `Enter app →` button linking to `/app`.
- Transparent over the hero; solid `--night` with a blur once scrolled.

**Tape counter (fixed, bottom-left on desktop):** `▶ 00:00:00`, which advances with scroll progress, plus a thin pink progress bar. Hidden on phones.

### 00 · Hero — `00-hero-golden-hour.jpg`
- H1, in chrome: **DON'T PICK A MEME.** Followed by the script line ***Own them all.***
- Sub: "The whole Solana meme market in one token. Hosted by two guys who really shouldn't be giving advice."
- CTAs:
  - **Explore the AJ 500** (primary) → `/app`
  - **Meet the hosts ↓** (secondary) → `#hosts`
- Name tags: `BULL · Django (former slave)` placed over Django, and `BEAR · Porky Peppa` over Porky. Positions are percentages of the image, tuned at build time.
- Ticker along the bottom edge:
  - Leading item: `AJ500 · {holdings} memes`.
  - Then live constituents: `SYMBOL $price ±24h%`.

### 01 · The problem — `01-porky-bad-night.jpg`
- Eyebrow: `EP. 01 — THE PROBLEM`
- H2: **PICKING MEMES IS A CASINO.**
- Line: "For every runner, a graveyard of rugs."
- **Slot machine:** three reels showing meme tickers that land on three skull icons and the word **RUGGED**.
- Porky bubble: *"Bought the top. Again."*

### 02 · The idea — `02-coin-pool-cannonball.jpg`
- Caption: "So Django had an idea…"
- H2: **DON'T PICK ONE.** Followed by the script line ***Buy the whole pool.***
- Django bubble: *"What if we just bought… everything?"*
- Porky bubble: *"…that's actually not stupid."*

### 03 · How it works — `#how`
- H2: **HOW IT WORKS**
- Steps:
  1. **Pick an index:** cards for AJ 500 · The Culture 20 · Next Up, with their constituent counts from the snapshot.
  2. **Hold one token:** "One token. A slice of every meme inside." Tagged `COMING SOON`.
     - Porky bubble: *"Token's not live yet. Relax."*
  3. **Rules do the rebalancing:** "Dead coins out. New runners in. Every month."
- Closing Porky bubble: *"No vibes. Just rules. Fine."*

### 04 · Proof: the live board — `#board`
- A counter rolls up to the live AJ 500 holdings count (snapshot value until the live data arrives). Next to it: **MEMES. ONE TICKER.**
- Two rows of token logos drift in opposite directions.
- Top 5 holdings by weight, each with symbol, live price and 24h change.
- Porky bubble: *"Still memes. Still risky. Just less stupid."*
- CTA: **See the full AJ 500 →** `/app`
- Small print: "Reference index · token not yet issued · prices from Jupiter".

### 05 · Meet the hosts — `#hosts`
| | Django (former slave) — THE BULL | Porky Peppa — THE BEAR |
|---|---|---|
| Stats | HOPIUM 99 · PATIENCE 12 · CONVICTION 100 | REALISM 97 · FUN 8 · TOLD-YOU-SO 100 |
| Bio | "Woke up in Miami in 2020 with no memory and a strong feeling about dog coins. Has never once sold." | "Same morning, different beach. Reads the charts, reads the room, and somehow still ends up here." |
| Quote | "Number go up." | "I've seen this movie before." |

- The X link appears only if a handle is set in `copy.ts`. Handles are an open item, so the links are hidden until then.

### 06 · Lore — `#lore`
- H2: **NOBODY KNOWS WHERE THEY CAME FROM.**
- Case-file cards:

| Images | Stamp | Caption |
|---|---|---|
| 07a + 07b | `MAR 13 2020 · 06:42` and `· 06:57` | "Opposite ends of Miami. No memory. No ID. Just vibes." |
| 08 | `NOV 2021 · 03:14` | "9-to-5 coders. Night-shift degens." |
| 10 | `TODAY` | "…they sort of made it." |

- No rumour cards: the lab and juju-portal cards were removed at the user's request.

### 07 · Send-off — `09-sendoff-convertible.jpg`
- H2: **STOP PICKING. START OWNING.**
- CTAs:
  - **Enter the app →** `/app`
  - **Follow the pod on X**, shown only if a handle is set.

### Footer
- Logo and links.
- Disclaimer: "The AJ 500 is a published reference index. No token, vault or ETF has been issued yet and mainnet deposits are disabled. Memecoins are extremely risky. Nothing here is financial advice."
- `© 2026 AjeyMarkets`.

## 6. Motion choreography (GSAP)

**Engine:** GSAP with ScrollTrigger and SplitText (free since 2025), plus Lenis for smooth scrolling.

**Responsive modes:** `gsap.matchMedia()` defines three modes:
- **desktop:** `(min-width: 900px) and (prefers-reduced-motion: no-preference)`
- **mobile:** `(max-width: 899px) and (prefers-reduced-motion: no-preference)`
- **reduced:** `(prefers-reduced-motion: reduce)`

The server-rendered markup is the **final state** of every section, so the page is complete without JavaScript and in reduced mode. Animations only set start states on the client.

**Lenis:** runs in desktop mode only. It is driven from `gsap.ticker`, calls `ScrollTrigger.update` on scroll, and uses `lagSmoothing(0)`.

| Section | Desktop | Mobile | Reduced |
|---|---|---|---|
| **Intro (on load, ≈1.5s)** | VHS "▶ PLAY" flash plus tracking-line glitch; photo fades in with a slow push-in (scale 1.08 → 1); H1 letters slam in (SplitText chars, stagger); script flickers on (opacity keyframes); name tags pop; ticker slides up | Same, shorter (≈1s), no glitch lines | Content visible immediately |
| **Hero scroll** | Scrubbed over the hero's height: photo scales 1 → 1.15 toward the characters, headline drifts up and fades | Headline fade only | — |
| **01 Problem** | Pinned `+=150%`: headline lines reveal; slot reels spin (scrubbed) and land on skulls and RUGGED; Porky bubble pops | Not pinned; reveal on enter; reels spin once on enter | Static final state |
| **02 Idea ★** | Pinned `+=200%`: starts at scale ≈2.4 with origin on Django's face plus caption → zooms out to scale 1 revealing pool and Porky → H2 and script land in the sky → three parallax layers of code-drawn gold coins burst across → Django bubble, then Porky reply | **Kept**: pinned `+=120%` zoom-out (smaller start scale ≈1.8); coins reduced to one layer | Static final state |
| **03 How it works** | Pinned `+=250%`: steps advance one at a time; an SVG arrow draws itself between steps; step 1 cards fan out; step 2 token logos (live icons, falling back to symbol chips) converge into a spinning chrome AJ500 coin; step 3 rows strike out in red and new rows slide in green | Not pinned; the three steps stack vertically with reveal on enter | Static |
| **04 Proof** | Counter rolls up on enter; logo rows drift continuously and speed up with scroll velocity; top-5 rows stagger in | Same, without the velocity coupling | Static, no drift |
| **05 Hosts** | Cards slide in from opposite sides; pointer tilt (±10°) with a holographic foil sheen (`color-dodge` gradient following the pointer, via `gsap.quickTo`), on hover-capable devices only | Cards stack; no tilt | Static |
| **06 Lore** | Pinned horizontal scroll: the track translates by its overflow width, and cards straighten slightly as they cross centre | Vertical stack with reveal | Static |
| **07 Send-off** | Pinned `+=150%`: **camera-tracking pan.** The photo (scale 1.15) slides slowly right to left while horizontal speed streaks and a blurred road layer sweep faster, then the H2 gets a chrome shine sweep | Not pinned; shine sweep only | Static |

> **Change from the conversation:** the send-off was described as "the car drives across while the skyline slides slower behind it". That needs the car cut out of the photo, which a single generated image doesn't allow. The spec uses a camera-tracking pan with speed streaks instead, which gives the same sense of motion. A separate cut-out car image would allow true layered parallax later.

**Cleanup:** every ScrollTrigger and tween is scoped with `useGSAP` (`@gsap/react`), so it's reverted on unmount and on `matchMedia` changes. ScrollTrigger refreshes after fonts and images load.

## 7. Architecture

### Routing
Two root layouts using route groups. This isolates the app's global CSS from the landing page: Next.js 16 does not unload global stylesheets on client navigation, and moving between root layouts forces a full page load.

```
app/
  (landing)/
    layout.tsx            # root layout for "/": <html>/<body>, next/font, landing.css, metadata
    page.tsx              # server component composing the sections
    landing.css           # landing-only tokens, reset, grain/scanline overlays
    opengraph-image.jpg   # 1200×630 crop of the hero
  (app)/
    layout.tsx            # current app/layout.tsx, moved (imports ../globals.css)
    app/page.tsx          # current app/page.tsx, moved → served at /app
  global-not-found.tsx    # neon 404 (needs experimental.globalNotFound)
  globals.css             # unchanged, used only by (app)
  api/…                   # unchanged
```

- `next.config.ts` gains `experimental: { globalNotFound: true }`. Everything else in it stays as it is (headers and CSP unchanged).
- Links from the landing page to `/app` are plain `<a>` elements, because a navigation between root layouts is a full load anyway.

### Components
- Everything lives in `components/landing/`. Each component has a co-located `*.module.css`.
- **Sections:** `nav` · `tape-counter` · `hero` · `problem` (with `slot-machine`) · `idea` · `how-it-works` · `proof` · `hosts` · `lore` · `sendoff` · `footer`
- **Primitives:** `chrome-text` · `neon-text` · `bubble` · `name-tag` · `ticker` · `holo-card` · `case-file-card` · `gold-coins`
- **Client components:**
  - `motion-provider` (`"use client"`) registers the GSAP plugins once and owns Lenis and `matchMedia`.
  - Sections that animate are client components that use `useGSAP`.
  - Static markup stays server-rendered where possible.

### Libraries
New dependencies are `gsap`, `@gsap/react` and `lenis`. SplitText ships inside `gsap`. Nothing else is added.

### Data
- `lib/landing/market-feed.ts` contains **pure functions**:
  - `snapshotFeed(snapshot)` derives index counts and ticker symbols from `data/market-snapshot.json`. It is used for the server render.
  - `liveFeed(overview)` maps the `/api/markets` response to:
    - ticker rows: `{ symbol, price, change24h }`, with `price` and `change24h` nullable;
    - the top 5 holdings by live `weight`, falling back to `rebalanceWeight` when the live weight is `null` (any constituent price is missing);
    - the logo list `{ symbol, icon }`;
    - the AJ 500 holdings count.
  - Formatters:
    - `formatPrice`, which handles sub-cent prices such as `$0.0000039`;
    - `formatChange`, which adds a sign and returns `null`-safe output.
- A client hook, `useLiveMarket()`, fetches `/api/markets` once after first paint.
  - On failure it keeps the snapshot feed and sets `pricesUnavailable`. The ticker then shows symbols only, with a small "prices unavailable" note.
  - Values are never invented.
- Token icons are plain `<img loading="lazy">` with `alt` set to the symbol, because the icon hosts vary and CSP allows `https:`. Any icon that fails to load falls back to a symbol chip.

### Images
- `next/image` with explicit dimensions for every `public/landing` image.
- The hero has `priority` and `sizes="100vw"`. All other images are lazy.
- Bubble avatars are CSS crops of `03` and `04`; there are no extra files.

## 8. Performance and accessibility

- **Fast first paint:** the hero image and fonts are the only above-the-fold assets. Motion JS loads with the landing page but never blocks the server-rendered content.
- **No layout shift:** every media element has fixed dimensions.
- **Structure:**
  - One `h1`; one `h2` per section.
  - Landmarks: `header`/`nav`, `main`, `footer`.
  - Every image has descriptive `alt` text. Decorative layers (grain, scanlines, coins, streaks) are `aria-hidden`.
- **Keyboard and focus:**
  - All CTAs are reachable and have a visible focus ring (pink outline).
  - Pinned sections never trap focus.
- **Contrast:** text over photos sits on gradient scrims that keep WCAG AA.
- **Reduced motion:** reduced mode gives the full content with no pinning, no smooth scroll and no flicker.

## 9. Testing and verification

- **Unit tests** (`tests/landing-feed.test.ts`, Node test runner, matching the existing tests). `market-feed.ts` must cover:
  - snapshot-only output;
  - a live overview with full data;
  - tokens with missing `token`, null prices and missing `priceChange`;
  - top-5 ordering by weight;
  - sub-cent and large price formatting;
  - positive, negative and zero change formatting.
- **Project checks:** `npm run lint`, `npm run typecheck`, `npm test` and `npm run build` must all pass.
- **Visual review** with headless Chrome:
  - full-page screenshots at 1440×900 and 390×844 in reduced-motion mode, which shows every section in its final state;
  - scripted scroll-position screenshots of the pinned sections on desktop;
  - each one reviewed before calling the work done.
- **Manual smoke test:**
  - `/` renders;
  - `/app` renders the existing terminal unchanged;
  - an unknown URL shows the neon 404;
  - `/api/markets` is unaffected.

## 10. Out of scope (this round)

- Restyling the app at `/app` to match the new brand.
- 9:16 phone-specific images; video loops.
- Waitlist or email capture; analytics.
- Blurring the brand logos visible in the generated images: the Ferrari badges, Monster and Celsius cans, and the Yankees caps. These stay unless the user asks.
- Any contract or on-chain change.

## 11. Open items

- **X handles** for Django, Porky and the pod. The links stay hidden until these are provided.
- **Image resolution:** the source images are 1.4–1.9k px wide, so the hero will be slightly soft on very large or retina screens. A higher-resolution re-export can drop in later with the same filenames.
- **Name-tag positions** over the hero characters get tuned visually during the build.
