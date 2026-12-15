# AjeyMarkets — Don't Pick a Meme. Own Them All.

> **Track:** **Long Tail Hackathon — Trading & Financial Markets with CoinGecko Data (Dec 1–15, 2026)**
> - **Live Production App (Landing):** [https://ajeymarkets.vercel.app](https://ajeymarkets.vercel.app)
> - **Live Market Terminal (No Wallet Needed to Explore):** [https://ajeymarkets.vercel.app/app](https://ajeymarkets.vercel.app/app)
> - **Instant Above-the-Fold SOL Zap & Blink Card (`$CULT20`):** [https://ajeymarkets.vercel.app/zap/cult20](https://ajeymarkets.vercel.app/zap/cult20)
> - **Judge Read-Only Governance & Security Portal:** [https://ajeymarkets.vercel.app/admin](https://ajeymarkets.vercel.app/admin)
> - **100% Auditable Hackathon Diff (`Dec 1–15, 2026`):** [`compare/pre-hackathon-baseline...main`](https://github.com/cap-blurr/AJEY-Index/compare/pre-hackathon-baseline...main) (`463+` files changed, `+37,800+` lines)
> - **Solana Devnet Program (`ajey_vault_v2`):** [`EjHrwKTiKvTbCYnCpzK3WSHwG4VA7D5rs7RpnPANqpq`](https://explorer.solana.com/address/EjHrwKTiKvTbCYnCpzK3WSHwG4VA7D5rs7RpnPANqpq?cluster=devnet)
> - **End-to-End Architecture & Mainnet Readiness Spec:** [`ajey/docs/hackathon/END-TO-END-ARCHITECTURE-SPEC.md`](ajey/docs/hackathon/END-TO-END-ARCHITECTURE-SPEC.md)

**AjeyMarkets** (named after *Aje*, the Yoruba deity of wealth and shared prosperity) turns Solana's single-coin memecoin casino into **risk-screened, physically backed, creator-monetized meme index vaults** powered by the **CoinGecko Pro/Analyst TypeScript SDK (`@coingecko/coingecko-typescript`) + Pro WebSocket** and **Anchor `0.31.1` (`ajey_vault_v2`)**.

Instead of praying on one coin across 15 manual swaps, traders **buy a whole meme narrative in one click with SOL**, **cash back out to SOL anytime** (or redeem the exact underlying tokens unconditionally), or **launch their own 5–20 coin custom meme ETF in one transaction to earn 60% of vault fees paid in SOL**.

---

## Visual Product Walkthrough (Live Production UI)

### 1. Landing — Dual-Track How It Works (`SOL -> Basket -> SOL` & `Launch -> Earn 60% Paid in SOL`)
![How It Works Dual Signal Tracks](ajey/docs/hackathon/visuals/00-how-it-works.png)

### 2. Discover — Live CoinGecko Market Regime, 3D Coverflow Starter Packs & Sticky Basket Dock
![Discover Meme Indexes and 3D Coverflow](ajey/docs/hackathon/visuals/01-discover-coverflow.png)

### 3. Create & Prove — Meme Roulette Wheel & CoinGecko Historical ROI Proof (With Outlier Stress Toggles)
![CoinGecko Historical ROI Proof Backtester](ajey/docs/hackathon/visuals/02-create-roi-backtest.png)

### 4. 1-Signature Launch — Live Solana Vault, Rendered `1200×630` Social OG Card & Native Solana Blink
![Viral Launch Share Card and Solana Blink](ajey/docs/hackathon/visuals/03-viral-launch-blink-card.png)

### 5. Instant SOL Zap (`/zap/[id]`) — Pulsing CoinGecko WebSocket NAV, 1-Click Buy with SOL & Sell for SOL
![Instant SOL Zap and Sell for SOL Desk](ajey/docs/hackathon/visuals/04-instant-sol-zap.png)

### 6. Dual Live Leaderboards — Best Performing Creator Indexes & Highest Volume (60% Creator Earnings in SOL)
![Dual Live Leaderboards](ajey/docs/hackathon/visuals/05-dual-leaderboards.png)

### 7. User & Creator Dashboard (`/app/dashboard`) — Live Positions, 1-Click SOL Exits & Direct SOL Fee Claims
![User Portfolio and Creator SOL Dashboard](ajey/docs/hackathon/visuals/06-user-creator-dashboard.png)

### 8. Isolated Protocol Admin Console (`/admin`) — 5 Separated On-Chain Role Keys, Fee Vaults & Judge Audit View
![Isolated 5-Role Protocol Admin Console](ajey/docs/hackathon/visuals/07-isolated-admin-console.png)

---

## How to Use AjeyMarkets (User & Judge Guide)

AjeyMarkets works **instantly with zero wallet connection** for live CoinGecko research, backtesting, and governance verification, and supports **Phantom, Solflare, Backpack, and OKX on Solana Devnet** for live on-chain vault launches, SOL Zaps, atomic sells, and creator fee claims.

### Part A — Instant Exploration (No Wallet Needed, ~60 Seconds)
1. **Landing & Dual-Track Overview (`/`):** Open [ajeymarkets.vercel.app](https://ajeymarkets.vercel.app) to watch/toggle the Miami podcast hero, see the **Dual-Track How It Works** flow (**Invest SOL in a meme basket** vs. **Create your own & earn 60%**), and review Django & Porky's **Why Ajey Beats the Trenches** risk ledger. Click **Enter app** (or **Open Live Terminal**).
2. **Inspect Live CoinGecko Telemetry (`API X-Ray`):** In the top header on any `/app` tab, click **`API X-Ray`** to expand the live server-proxied CoinGecko endpoint trace bar showing exact SDK routes, HTTP status, latency, plan tier (`All` / `Analyst+`), and cache status (`0` client keys exposed).
3. **Discover Narratives & Screen Memes (`/app/discover`):**
   - Check the top **Global Market Regime & News** strip (7-day Fear & Greed delta, SOL dominance, trending coins, and crypto headlines).
   - Browse the **3D Focus Coverflow Carousels** for **Ready-to-Trade Meme Indexes** (`$CULT20`, `$DOGPND`, `$CATCBL`, `$TRENCH`, `$AISLOP`, `$META6`) and **Trending Solana Narratives** (scored `0–100` by glowy **Meta Heat** semi-rings).
   - Filter **Breakout Runners** (**Trending**, **New Launches**, or search any Solana ticker/mint) to inspect live CoinGecko price, MCap, DEX reserve liquidity, **7d Holder Conviction** (`GROWING` / `STEADY` / `BLEEDING`), **LP Rug-Pull Alerts**, **2% Pool-Depth TVL Cap**, and **SPL / Token-2022 Authority Verdict** (`ADMIT` / `WATCH` / `REJECT`).
4. **Spin, Prove & Launch Without Survivorship Bias (`/app/create`):**
   - Click **`+`** on 5–20 coins in `Discover`, click **`Remix`** on any starter pack/leaderboard vault, or click **`Spin Wheel (+1 Meme)`** inside **`Create`** (`Spin, prove & launch`) to deal screened CoinGecko Solana memes one by one.
   - Review the **CoinGecko Historical ROI Proof** Y-axis chart (`7D` / `30D` / `90D` / `180D` / `1Y` weighted index ROI vs. single-coin median & SOL) with interactive **`Included/Excluded Best`** and **`Included/Excluded Worst`** outlier toggles *(pure meme drafts match on-chain Devnet vaults 1:1)*.
   - Click **`Spin Name`** (36 unique presets + duplicate-name launch blocker), open **`Customize Fees & Weights`** to choose **`Capped √MCap (Rec)`** or **`Equal Weight`** (with **`Auto-Fix Weights`** enforcing `24%` max single-coin cap so `Effective N >= 4.0`).
5. **Check Leaderboards & Judge Governance Audit (`/app/leaderboards` & `/admin`):**
   - Open **`Leaderboards`** to compare **Best Performing Creator Indexes** (`24h` & `Since Launch` CoinGecko fixed-unit ROI) and **Highest Volume Indexes** (displaying creator earnings in **SOL** + USD equivalent), with 1-click **Trade** and **`Remix`** actions.
   - Open [`/admin`](https://ajeymarkets.vercel.app/admin) (also linked in the footer as **Protocol Admin**) and click **`Judge Read-Only Audit View`** to verify `5 / 5` distinct Devnet governance keys, live Cold Fee Treasury & role balances, and protocol safety caps without connecting an admin wallet *(authorized operators can connect Phantom and cleanly **`Sign Out`** without silent reconnect)*.

### Part B — Live Solana Devnet Trading & Creator ETF Launch (~90 Seconds)
1. **Switch Wallet to Solana Devnet:** In **Phantom** (or Solflare / Backpack), open **Settings -> Developer Settings -> Testnet Mode -> Solana Devnet**, fund with Devnet SOL ([faucet.solana.com](https://faucet.solana.com)), and click **Connect wallet** in the top header. *(Switching accounts inside Phantom hot-swaps your isolated drafts, portfolio, and permissions instantly with zero page reload.)*
2. **Buy Any Index in 1 Click with SOL (`/app/vaults` or `/zap/cult20`):**
   - Pick any live vault (e.g., **`The Culture 20 ($CULT20)`** or **`Cat Cabal ($CATCBL)`**), see the pulsing **`● LIVE WS`** CoinGecko NAV, select **`Buy with SOL`** (`0.1 / 0.25 / 0.5 / 1 SOL` presets or custom), and approve once. Your SOL escrows into an on-chain decaying-quote `ZapOrder` PDA and fills immediately into physically backed vault shares in your wallet.
3. **Sell for SOL in 1 Phantom Popup (Unconditional On-Chain Unwind):**
   - Switch to **`Sell for SOL`** (`25% / 50% / 75% / Max`), approve **1 Phantom signature**, and receive exact live CoinGecko NAV in SOL (net of exit fee) immediately while the protocol burns your shares and unwinds the underlying vault reserves via unconditional `burn_for_claim` + chunked `claim_constituents` (open even during an Emergency Mint Pause).
4. **Launch Your Own Meme Index & Claim 60% Creator Fees in SOL (`/app/create` -> `/app/dashboard`):**
   - In **`Create`**, click **`Launch $TICKER On-Chain (Earn 60% SOL Fees)`** (single wallet signature via Keeper ALT) to deploy your vault and auto-scroll to the celebratory viral share card with **`Zap SOL into $TICKER`**, **`Copy Zap & Blink Link`** (`/zap/[id]` + `/actions.json`), and **`Post on X`** (auto-embedding dynamic `1200x630` PNG card `/og/vault/[id]`).
   - Open **`Dashboard` (`/app/dashboard`)** anytime to track live index holdings (`Zap More` / `Sell for SOL`), manage vaults you created, and click **`Claim SOL`** to harvest your `60%` creator fees directly in SOL in 1 signature.

---

## Pre-Hackathon Baseline vs. Built During Long Tail Hackathon (Dec 1–15, 2026)

AjeyMarkets is an existing concept whose pre-hackathon state is frozen at git tag **`pre-hackathon-baseline`** (commit `73d40d9`, Oct 7, 2026). Every line engineered during the Dec 1–15, 2026 sprint (`463+` files changed, `+37,800+` insertions) is publicly auditable at:
**[`https://github.com/cap-blurr/AJEY-Index/compare/pre-hackathon-baseline...main`](https://github.com/cap-blurr/AJEY-Index/compare/pre-hackathon-baseline...main)**

| Layer | Pre-Hackathon Baseline (`73d40d9`, Oct 2026) | Built During Long Tail Hackathon (`Dec 1–15, 2026`) |
|---|---|---|
| **CoinGecko Integration** | None (snapshot JSON + basic public Jupiter/gecko fetch; zero SDK, zero risk/backtest/WebSocket feeds). | **31 server-only `@coingecko/coingecko-typescript` (`v9.1.0`) Pro SDK endpoints + 1 Pro WebSocket (`OnchainSimpleTokenPrice`) -> SSE stream**, bounded `<5m` ephemeral TTL cache, Zod schemas, and global **`API X-Ray`** live trace inspector. |
| **Discovery, Risk & Backtest Engine** | Static `AJ 500` reference list; no authority, holder, LP-drain, or pool-depth checks. | **Meta Heat (`0–100`)** narrative radar, `good_gt_score` megafilter + fresh launch screener, **7d Holder Conviction Curve**, **LP Rug-Pull Detector**, Mainnet RPC SPL/Token-2022 extension & authority gate, LP-adjusted Top-10 concentration, **Adaptive Capped `sqrt(MCap)`**, **2% pool-depth TVL caps**, **Wallet Churn Audit**, and **Survivorship-Honest Multi-Pool + RWA OHLCV Backtester**. |
| **Solana Smart Contracts** | Undeployed 8-token v1 prototype (`protocol/programs/ajey`); landing page labeled `"COMING SOON — token not yet issued"`. | **`ajey_vault_v2` (`EjHrwKTiKvTbCYnCpzK3WSHwG4VA7D5rs7RpnPANqpq`) deployed live on Solana Devnet** with **6 live starter vaults**, **20-token (`19 SPL + 1 Token-2022`) `1,223 / 1,232B` `v0` + ALT atomic mint**, daily `k` streaming fee rebase, `60/40` creator/treasury split, decaying-quote `ZapOrder` SOL-in + atomic SOL-out sell, **1-click SOL creator fee payouts**, unstoppable 2-step `burn_for_claim` exit, and **5-role on-chain Separation of Duties**. |
| **Terminal UX, Blinks & Social Cards** | Single-page localStorage paper-trading sandbox (now archived cleanly at `/app/sandbox`). | **5-tab terminal** (`Discover`, `Create`, `Vaults`, `Leaderboards`, `Dashboard`) + `/zap/[id]` above-the-fold trading pages, `actions.json` **Solana Blinks**, dynamic **1200x630 PNG OG cards** (`/og/vault/[id]`), **3D Focus Coverflow** carousels, **1-Meme Arcade Spin Wheel**, live multi-wallet account hot-switching, Dual-Track **How It Works**, and dedicated **`/admin`** governance portal. |

---

## How CoinGecko API is Used

All CoinGecko calls execute strictly server-side through the official **`@coingecko/coingecko-typescript` (`v9.1.0`) Pro SDK** (`ajey/lib/coingecko/client.ts` & `ajey/lib/coingecko/endpoints.ts`) plus **CoinGecko Pro WebSocket (`wss://stream.coingecko.com/v1`)** bridged via `/api/cg/stream` so `COINGECKO_API_KEY` never enters client bundles:

| Product Capability | CoinGecko Pro SDK / WebSocket Endpoints | Why It Drives the Product |
|---|---|---|
| **Global Market Regime & News Strip (`/api/cg/regime`)** | `GET /global`, `/global/fear_and_greed_chart`, `/search/trending`, `/news`, `/ping`, `/key` | Surfaces real-time 7d Fear & Greed regime shifts, SOL/BTC dominance, trending search momentum, crypto news headlines, and Analyst quota health. |
| **Narrative Meta Heat Radar (`/api/cg/metas`)** | `GET /onchain/categories`, `/onchain/categories/{id}/pools` | Filters to Solana-native liquidity and scores breaking meme metas (`0–100` **Meta Heat**) using 1h/6h volume acceleration, pool reserves, and 24h trade counts. |
| **New & Breakout Meme Screener (`/api/cg/discover`)** | `GET /onchain/pools/megafilter` (`checks=good_gt_score`), `/onchain/networks/solana/new_pools`, `/trending_pools`, `/onchain/search/pools` | Spots newly launched and surging Solana meme coins with live price, MCap/FDV, 1h/6h/24h % moves, 1h buy/sell pressure, and DEX reserve liquidity. |
| **Rug, Authority, Holder Conviction & LP-Drain Gate** | `GET /onchain/networks/solana/tokens/{mint}/info`, `/top_holders`, `/holders_chart`, `/pools`, `/top_traders`, `/pools/{pool}/liquidity_events` | Screens out honeypots, active `mint_authority` / `freeze_authority`, high LP-adjusted Top-10 concentration, bleeding 7d holder counts, and active LP rug removals before a coin can enter an index. |
| **Live Vault NAV, Real-Time Ticks & 2% Pool-Depth Caps (`/api/v2/baskets`, `/api/cg/stream`)** | `WSS OnchainSimpleTokenPrice` (`G1`), `GET /onchain/networks/solana/tokens/multi/{mints}`, `/onchain/simple/networks/solana/token_price/{mints}`, `/simple/price` | Streams live constituent price ticks, values every vault share (`u_i = b_i * k`), powers 24h & inception ROI on **Best Performing Creator Indexes**, prices SOL Zaps/Blinks/OG cards, and sets 24h expiring 2% pool-depth `supply_cap` heartbeats. |
| **Survivorship-Honest Multi-Pool & RWA Backtester (`/api/cg/backtest`)** | `GET /onchain/networks/solana/tokens/{mint}/ohlcv/day` (`include_inactive_source=true`), `/pools/{pool}/ohlcv/day`, `/coins/{id}/market_chart`, `/rwas/markets`, `/rwas/{id}`, `/rwas/{id}/market_chart`, `/derivatives/underlyings` | Replays fixed physical unit recipes across PumpSwap -> Raydium/Meteora pool migrations (retaining rugged/dead coins and daily `k` fee decay) alongside tokenized RWA shock-absorber sleeves (`GLDx`, `SGOVx`, `SPYx`). |
| **Solana Wallet Churn & Concentration Audit (`/api/cg/wallet-audit`)** | `GET /onchain/wallets/{addr}/balances`, `/onchain/wallets/{addr}/pnl`, `/onchain/networks/solana/wallets/{addr}/trades` | Audits any Solana wallet's single-coin concentration, swap churn, and realized/unrealized PnL. |

### Data Retention, Ephemeral Caching & Attribution Compliance
- **Ephemeral In-Memory Cache Only (`<= 5 min` TTL):** `ajey/lib/coingecko/client.ts` uses an in-memory `Map` capped at `500` entries with `15s–300s` TTLs (`<< 24h`). Raw CoinGecko API responses are **never stored in a persistent database** or redistributed as downloadable raw datasets; static hackathon reference snapshots (`cult20-audit.json`) will be deleted upon hackathon conclusion (`Dec 31, 2026`).
- **Compliant Attribution & Derived-Metric Disclaimer:** Every screen displaying market data renders hyperlinked **[Data provided by CoinGecko](https://www.coingecko.com/en/api?utm_source=ajeymarkets&utm_medium=referral)** and **[On-chain data provided by GeckoTerminal](https://www.geckoterminal.com?utm_source=ajeymarkets&utm_medium=referral)** badges, and explicitly labels all risk verdicts, Meta Heat scores, allocation weights, and backtests as *"Computed by AjeyMarkets"*.

---

## How Solana is Used (Live Verified Devnet Proof)

- **Anchor `0.31.1` Program (`ajey_vault_v2`):** [`EjHrwKTiKvTbCYnCpzK3WSHwG4VA7D5rs7RpnPANqpq`](https://explorer.solana.com/address/EjHrwKTiKvTbCYnCpzK3WSHwG4VA7D5rs7RpnPANqpq?cluster=devnet) · Program Upgrade Tx: [`67Jip5a…`](https://explorer.solana.com/tx/67Jip5aSoMRUDRWKTRpgGYi9JqKC9348FySDVsbDKkF1jYJbzxWUxCJzCs8kDJ6dNM7gWZ1ZJBZGXLugd9GQFbho?cluster=devnet)
- **20-Token (`19 SPL + 1 Token-2022`) Single-Tx Atomic Mint Proof (`1,223 / 1,232` bytes via `MessageV0` + ALT `5SDXjCASn5DWspbXmuo53k4vy9xUxPZWYH77t4nCxjFn`):** [`3i93NwZf…`](https://explorer.solana.com/tx/3i93NwZfkpXRUMJxERQxHpQ4gCGPUAE67rzbQ9wigcFCyV4tKGfXAcmBixGYFGoJxNK1TweTQ7D395mmxeam3gvV?cluster=devnet)
- **1-Signature Custom Creator Vault Launch & SOL-In / SOL-Out Execution:** Uses Keeper ALT `8hFHyxZbRsQVmYiCzvidLa8Zo48Ahrcky7Fw2qEYk3qT` for 1-signature `create_basket` launches, decaying-quote `ZapOrder` PDAs (`open_zap_order -> fill_zap_order` / `withdraw_expired_zap`), atomic SOL-out unwind (`/api/devnet/v2-zap-sell`), 1-click SOL creator fee claim (`/api/devnet/v2-claim-creator-sol`), pure HTTP signature confirmation (zero brittle browser WebSocket hangs), and **Solana Actions / Blinks** (`/actions.json` -> `/api/actions/basket/[id]`).
- **5-Domain On-Chain Separation of Duties (`GovernanceConfig` Tx [`3XbSoDH…`](https://explorer.solana.com/tx/3XbSoDHAZJ2DjXWnykLYuopMG8fU9c5DWx4HDb68ozqTeBdAKXqVyMwGBUsQ1vou1tYfH8wMPQYYS4BbcguG2EFm?cluster=devnet)):**
  1. `Admin` (2-step Squads handover, zero vault-drain instructions): `4MsFftUp62dNXAbFTpip1prCWJFaJcQ9i7CqaFoaVp4s`
  2. `Emergency Guardian` (asymmetric 1-block mint pause only): `5NftD3FEUCb7DvTGEnfg8evYthrmdtjDCBR7nh6q1qyV`
  3. `CoinGecko Risk & Zap Keeper` (24h expiring 2% pool-depth caps): `CBf7k4E5ZTw76pC1F4iDRmxWBSd5V33rjaGMdhJEFNzG`
  4. `Protocol Cold Fee Treasury` (`40%` creator-tier fee share + `0.20%` SOL Zap): `EpvH48K8JKK6j26PiPgcxYahnkr9pdE6Y86rYVw9a8Qh`
  5. `Blink / Frontend Host Fee Vault` (`0.30%` SOL Blink host fee): `GcPiuzWdmeBZT8zFeUAdwn8PQDPSmeKEu3jdrMj3Ju5Z`

### 6 Live Starter Meme Index Vaults on Solana Devnet

| Ticker | Name | Tier & Fee Split | Constituents | Vault PDA |
|---|---|---|---|---|
| **`$CULT20`** | The Culture 20 | Flagship (`100%` Treasury) | 20 (`19 SPL + 1 T22`) | [`7GrhiGYZ…`](https://explorer.solana.com/address/7GrhiGYZB1jA1EeebigvoC42cLL694M6uc91NkCTzhee?cluster=devnet) |
| **`$CATCBL`** | Cat Cabal | Creator (`60%` Creator / `40%` Proto) | 6 (`POPCAT, MEW, PENGU…`) | [`8HgGcxe9…`](https://explorer.solana.com/address/8HgGcxe9nYpAahr81pLXEc6bQibBZExaiUbYejqsitqb?cluster=devnet) |
| **`$TRENCH`** | 3AM Trench Survivors | Creator (`60%` Creator / `40%` Proto) | 7 (`FARTCOIN, ANSEM, PNUT…`) | [`2F7wftVt…`](https://explorer.solana.com/address/2F7wftVtCped2ZX5oAtzMP5uSCAo6QsRZyWRkEwKzTPU?cluster=devnet) |
| **`$DOGPND`** | The Dog Pound | Creator (`60%` Creator / `40%` Proto) | 6 (`BONK, $WIF, PENGU…`) | [`4nFmASYb…`](https://explorer.solana.com/address/4nFmASYbTVYBEbTxaopb8ubC1w3hbHLedXho43s2mytz?cluster=devnet) |
| **`$AISLOP`** | Sentient Slop Syndicate | Creator (`60%` Creator / `40%` Proto) | 6 (`ZEREBRO, GOHOME, TROLL…`) | [`zKJCZhq3…`](https://explorer.solana.com/address/zKJCZhq3myh1DQAdwJMSP9w2Pp2Q1Ww3zR8vhEvJxfr?cluster=devnet) |
| **`$META6`** | Miami Headline Chaos | Creator (`60%` Creator / `40%` Proto) | 6 (`TRUMP, GOHOME, $WIF…`) | [`4pdy43ye…`](https://explorer.solana.com/address/4pdy43yeqheCrztsicAUW2oduBD4fdUXYA3m1NErvZP4?cluster=devnet) |

---

## Run It Yourself (Local Setup & Judge Verification)

**Prerequisites:** Node.js `>= 22.13.0` and `npm`. The Next.js 16 application and Anchor workspace live in [`ajey/`](ajey/).

```bash
git clone https://github.com/cap-blurr/AJEY-Index.git
cd AJEY-Index/ajey
npm ci
cp .env.example .env.local
# Add your server-only COINGECKO_API_KEY in ajey/.env.local (never exposed to client bundles)
npm run dev
```

Open:
- `http://localhost:5173` — Landing page & Dual-Track How It Works
- `http://localhost:5173/app` — 5-Tab Market Terminal (`Discover`, `Create`, `Vaults`, `Leaderboards`, `Dashboard`)
- `http://localhost:5173/zap/cult20` — Direct `$CULT20` Instant SOL Zap & Blink view
- `http://localhost:5173/admin` — Protocol Governance & Judge Read-Only Security Audit Portal

### Environment Variables (`ajey/.env.example` — Placeholder Reference Only)

| Variable | Required | Scope | Purpose |
|---|---|---|---|
| `COINGECKO_API_KEY` | **Yes** | Server-only | CoinGecko Pro/Analyst API key powering `@coingecko/coingecko-typescript` & Pro WebSocket (`/api/cg/*`, `/api/v2/baskets`). |
| `SOLANA_RPC_URL` | **Yes** (default in `.env.example`) | Server-only | Solana Devnet RPC (`https://api.devnet.solana.com`). |
| `SOLANA_MAINNET_RPC_URL` | Optional (default in `.env.example`) | Server-only | Read-only Mainnet RPC for binary SPL vs. Token-2022 extension & authority inspection. |
| `AJEY_TRANSACTIONS_ENABLED` | Optional (`false`) | Server-only | Legacy v1 guard flag (`ajey_vault_v2` reads live Devnet PDAs automatically). |
| `DEVNET_OPERATOR_SECRET` | Optional (Devnet keeper) | Server-only | JSON 64-byte Devnet keeper keypair enabling 0-popup Judge Constituent Faucet, instant JIT SOL Zap/Sell fills, SOL creator fee claims, and 24h depth-cap heartbeats (already active on `https://ajeymarkets.vercel.app`). |
| `JUPITER_API_KEY` | Optional | Server-only | Optional higher rate limit for Jupiter quote inspection. |

### Run the Automated Verification Suite

```bash
cd ajey
npm run lint          # ESLint across app, SDK & server routes (0 errors)
npm run typecheck     # Next.js 16 route typegen + tsc --noEmit (0 errors)
npm test              # 83 TypeScript unit & invariant tests across 2 suites
npm run build         # Production Next.js 16 build

# Optional — Rust & Anchor 0.31.1 SBF smart contract verification (Linux / WSL Ubuntu):
cargo test --locked --manifest-path protocol/Cargo.toml
cargo-build-sbf --manifest-path protocol/programs/ajey_vault_v2/Cargo.toml
```

**Safety & Attribution Notice:** Mainnet vault custody is intentionally disabled pending third-party smart-contract audit; all live on-chain vault transactions run on verified **Solana Devnet**. Market data provided by [CoinGecko](https://www.coingecko.com/en/api?utm_source=ajeymarkets&utm_medium=referral) and [GeckoTerminal](https://www.geckoterminal.com?utm_source=ajeymarkets&utm_medium=referral); risk scoring, allocation weights, and backtests are computed by AjeyMarkets and do not constitute financial advice.
