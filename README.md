# AjeyMarkets — Don't Pick a Meme. Own Them All.

> **Built for the Long Tail Hackathon: Trading & Financial Markets with CoinGecko Data (Dec 1–15, 2026)**
> - **Live Production App:** [https://ajeymarkets.vercel.app](https://ajeymarkets.vercel.app) · **Market Terminal:** [https://ajeymarkets.vercel.app/app](https://ajeymarkets.vercel.app/app)
> - **100% Auditable Hackathon Diff (Dec 1–15, 2026):** [`compare/pre-hackathon-baseline...main`](https://github.com/cap-blurr/AJEY-Index/compare/pre-hackathon-baseline...main)
> - **Solana Devnet Vault v2 Program (`ajey_vault_v2`):** [`EjHrwKTiKvTbCYnCpzK3WSHwG4VA7D5rs7RpnPANqpq`](https://explorer.solana.com/address/EjHrwKTiKvTbCYnCpzK3WSHwG4VA7D5rs7RpnPANqpq?cluster=devnet)
> - **Full End-to-End Architecture & Mainnet Readiness Spec:** [`ajey/docs/hackathon/END-TO-END-ARCHITECTURE-SPEC.md`](ajey/docs/hackathon/END-TO-END-ARCHITECTURE-SPEC.md)

AjeyMarkets turns Solana's chaotic single-coin memecoin casino into **risk-screened, physically backed, creator-monetized meme index vaults** powered by the **CoinGecko Analyst API** and **Anchor `0.31.1` (`ajey_vault_v2`)**.

Traders spot surging on-chain narratives and newly launched Solana meme coins in real time, ape fun starter baskets (`$CULT20`, `$CATCBL`, `$DOGPND`, `$TRENCH`, `$AISLOP`, `$META6`) or **launch their own shareable meme index in one click to earn 60% of mint, redeem, and annual streaming fees**, and compete on live **Best Performing Creator Index** and **Highest Volume** leaderboards.

---

## Visual Product Walkthrough

### 1. CoinGecko Live Meta Discovery & Starter Meme Packs (`API X-Ray` Enabled)
![Discover and Starter Meme Packs](ajey/docs/hackathon/visuals/01-starter-metas-discovery.svg)

### 2. 1-Click Custom Meme Index Studio, Pool OHLCV Backtester & 60/40 Creator Launch
![Create Index and Backtest Studio](ajey/docs/hackathon/visuals/02-create-backtest-60-40.svg)

### 3. Dual Live Leaderboards: Best Performing Creator Indexes & Highest Volume
![Dual Live Leaderboards](ajey/docs/hackathon/visuals/03-dual-leaderboards.svg)

### 4. Distributed 5-Role Admin, Fee-Receiving Wallets & Non-Custodial Solvency
![Distributed 5-Role Security Architecture](ajey/docs/hackathon/visuals/04-distributed-5-role-security.svg)

---

## Pre-Hackathon Baseline vs. Built During Long Tail Hackathon (Dec 1–15, 2026)

Commit `73d40d9` (Oct 7, 2026) is tagged as `pre-hackathon-baseline`. Everything in [`compare/pre-hackathon-baseline...main`](https://github.com/cap-blurr/AJEY-Index/compare/pre-hackathon-baseline...main) was engineered during the Dec 1–15, 2026 hackathon sprint:

- **Pre-Hackathon Baseline (`73d40d9`):** Landing page (`app/(landing)`), simulated paper-trading catalog/lending sandbox (now tucked cleanly into the `Paper Sandbox` drawer), and an early 8-token v1 receipt prototype.
- **Built During Hackathon (`Dec 1–15, 2026`):**
  1. **CoinGecko Analyst Server Engine & Risk Gate (`ajey/lib/coingecko/*`, `ajey/app/api/cg/*`):** Official `@coingecko/coingecko-typescript` SDK + server-only proxy (`0` client key exposure), **Meta Heat** narrative velocity scorer, new-pool/trending/megafilter discovery, SPL vs. Token-2022 extension & authority gate, LP-adjusted Top-10 holder concentration, adaptive Capped `sqrt(MCap)` allocation algorithm, 2% pool-depth vault capacity governor, survivorship-honest pool OHLCV backtester + tokenized RWA sleeves (`GLDx`/`SGOVx`/`SPYx`/`SOL`), Solana wallet churn/concentration audit, and global **`[API X-Ray]`** telemetry toggle.
  2. **`ajey_vault_v2` Anchor Smart Contract (`ajey/protocol/programs/ajey_vault_v2/src/lib.rs`):** Zero-oracle physical in-kind ETF vaults supporting **5 to 20 constituents (`19 SPL + 1 Token-2022`) in a single `1,223 / 1,232`-byte `v0` + Address Lookup Table transaction**, vault-side daily recipe multiplier `k` streaming fee rebase, 24h expiring CoinGecko 2% depth supply caps, unstoppable 2-step `burn_for_claim -> claim_constituents` exit, `60/40` creator/protocol fee splitter, decaying-quote SOL `ZapOrder` escrow + JIT solver, Solana Actions / Blinks (`/api/actions/basket/[id]`), and **5-domain on-chain Separation of Duties** (`Admin != Guardian != RiskKeeper != Treasury != HostFeeRecipient`) + 2-step Squads multisig admin handover.
  3. **Fun Meme UX, 6 Live On-Chain Starter Indexes, 1-Click Creator Launch & Dual Leaderboards (`ajey/components/lab/*`):** Six live Solana Devnet meme vaults, Meme Name & Ticker Spinner, direct 1-click custom vault deployment + viral share permalinks (`/app?vault=`), Best Performing Creator Index & Highest Volume leaderboards, multi-wallet discovery (`Phantom`, `Solflare`, `Backpack`, `OKX`), and a live Distributed Admin & Fee Security Console.

---

## How CoinGecko API is Used

All CoinGecko Analyst requests run strictly server-side (`x-cg-pro-api-key` in `ajey/lib/coingecko/client.ts`) with Zod validation, bounded TTL caching, in-app **`[API X-Ray]`** live trace inspection, and compliant hyperlinked attribution ([Data provided by CoinGecko](https://www.coingecko.com/en/api?utm_source=ajeymarkets&utm_medium=referral) & [On-chain data provided by GeckoTerminal](https://www.geckoterminal.com?utm_source=ajeymarkets&utm_medium=referral); all derived risk scores & weights labeled *"Computed by AjeyMarkets"*):

| Product Capability | CoinGecko / On-Chain Endpoint | Why It Is Essential |
|---|---|---|
| **Live Meta Radar** | `GET /onchain/categories` | Computes **Meta Heat (`0–100`)** from 1h/6h volume surge, pool reserve depth, and 24h trade counts so traders spot breaking narratives early. |
| **New & Breakout Meme Discovery** | `GET /onchain/pools/megafilter`, `/networks/solana/new_pools`, `/trending_pools`, `/categories/{id}/pools`, `/search/pools` | Surfaces newly launched and surging Solana meme coins with real-time price, MCap/FDV, 1h/6h/24h % change, buy/sell flow, and DEX reserve liquidity. |
| **Rug, Authority & Concentration Gate** | `GET /onchain/networks/solana/tokens/{mint}/info` + Solana RPC mint unpack | Screens out honeypots, active `mint_authority` / `freeze_authority`, unsafe Token-2022 hooks/fees, and high LP-adjusted Top-10 concentration. |
| **Live Vault NAV, 24h Leaderboard ROI & 2% Depth Caps** | `GET /onchain/networks/solana/tokens/multi/{mints}`, `/onchain/simple/networks/solana/token_price/{mints}`, `/simple/price?ids=solana` | Prices every on-chain vault share (`u_i = b_i * k`), computes exact fixed-unit 24h basket returns for the **Best Performing Creator Indexes** leaderboard, quotes live SOL Zaps/Blinks, and sets 24h expiring 2% pool-depth `supply_cap` heartbeats. |
| **Survivorship-Honest OHLCV Backtester** | `GET /onchain/networks/solana/pools/{pool}/ohlcv/day` | Replays fixed physical unit recipes (including dead/drawn-down coins and daily `k` fee decay) against single-coin median drawdown and RWA shock-absorber sleeves. |

---

## How Solana is Used (Live Verified Devnet Proof)

- **Program (`ajey_vault_v2`):** [`EjHrwKTiKvTbCYnCpzK3WSHwG4VA7D5rs7RpnPANqpq`](https://explorer.solana.com/address/EjHrwKTiKvTbCYnCpzK3WSHwG4VA7D5rs7RpnPANqpq?cluster=devnet) (Upgrade Tx: [`67Jip5a…`](https://explorer.solana.com/tx/67Jip5aSoMRUDRWKTRpgGYi9JqKC9348FySDVsbDKkF1jYJbzxWUxCJzCs8kDJ6dNM7gWZ1ZJBZGXLugd9GQFbho?cluster=devnet))
- **20-Token (`19 SPL + 1 Token-2022`) Single-Tx Atomic Mint Proof (`1,223 / 1,232` bytes via `v0` + ALT `5SDXjCASn5DWspbXmuo53k4vy9xUxPZWYH77t4nCxjFn`):** [`3i93NwZf…`](https://explorer.solana.com/tx/3i93NwZfkpXRUMJxERQxHpQ4gCGPUAE67rzbQ9wigcFCyV4tKGfXAcmBixGYFGoJxNK1TweTQ7D395mmxeam3gvV?cluster=devnet)
- **5-Domain On-Chain Separation of Duties (`GovernanceConfig` Tx):** [`3XbSoDH…`](https://explorer.solana.com/tx/3XbSoDHAZJ2DjXWnykLYuopMG8fU9c5DWx4HDb68ozqTeBdAKXqVyMwGBUsQ1vou1tYfH8wMPQYYS4BbcguG2EFm?cluster=devnet)
  - `Admin`: `4MsFftUp62dNXAbFTpip1prCWJFaJcQ9i7CqaFoaVp4s`
  - `Emergency Guardian`: `5NftD3FEUCb7DvTGEnfg8evYthrmdtjDCBR7nh6q1qyV`
  - `CoinGecko Risk & Zap Keeper`: `CBf7k4E5ZTw76pC1F4iDRmxWBSd5V33rjaGMdhJEFNzG`
  - `Protocol Cold Fee Treasury (40% shares + 0.20% SOL)`: `EpvH48K8JKK6j26PiPgcxYahnkr9pdE6Y86rYVw9a8Qh`
  - `Blink / Frontend Host Fee Vault (0.30% SOL)`: `GcPiuzWdmeBZT8zFeUAdwn8PQDPSmeKEu3jdrMj3Ju5Z`

### 6 Live On-Chain Meme Index Vaults on Solana Devnet

| Ticker | Name | Tier & Fee Split | Constituents | Vault PDA |
|---|---|---|---|---|
| **`$CULT20`** | The Culture 20 | Flagship (`100%` Treasury) | 20 (`19 SPL + 1 T22`) | [`7GrhiGYZ…`](https://explorer.solana.com/address/7GrhiGYZB1jA1EeebigvoC42cLL694M6uc91NkCTzhee?cluster=devnet) |
| **`$CATCBL`** | Cat Cabal | Creator (`60%` Creator / `40%` Proto) | 6 (`POPCAT, MEW, PENGU…`) | [`8HgGcxe9…`](https://explorer.solana.com/address/8HgGcxe9nYpAahr81pLXEc6bQibBZExaiUbYejqsitqb?cluster=devnet) |
| **`$TRENCH`** | 3AM Trench Survivors | Creator (`60%` Creator / `40%` Proto) | 7 (`FARTCOIN, ANSEM, PNUT…`) | [`2F7wftVt…`](https://explorer.solana.com/address/2F7wftVtCped2ZX5oAtzMP5uSCAo6QsRZyWRkEwKzTPU?cluster=devnet) |
| **`$DOGPND`** | The Dog Pound | Creator (`60%` Creator / `40%` Proto) | 6 (`BONK, $WIF, PENGU…`) | [`4nFmASYb…`](https://explorer.solana.com/address/4nFmASYbTVYBEbTxaopb8ubC1w3hbHLedXho43s2mytz?cluster=devnet) |
| **`$AISLOP`** | Sentient Slop Syndicate | Creator (`60%` Creator / `40%` Proto) | 6 (`ZEREBRO, GOHOME, TROLL…`) | [`zKJCZhq3…`](https://explorer.solana.com/address/zKJCZhq3myh1DQAdwJMSP9w2Pp2Q1Ww3zR8vhEvJxfr?cluster=devnet) |
| **`$META6`** | Miami Headline Chaos | Creator (`60%` Creator / `40%` Proto) | 6 (`TRUMP, GOHOME, $WIF…`) | [`4pdy43ye…`](https://explorer.solana.com/address/4pdy43yeqheCrztsicAUW2oduBD4fdUXYA3m1NErvZP4?cluster=devnet) |

---

## Local Setup & Verification

The Next.js 16 application and Anchor workspace live in [`ajey/`](ajey/).

```bash
cd ajey
npm ci
cp .env.example .env.local
# Add your server-only COINGECKO_API_KEY in ajey/.env.local
npm run dev
```

Open `http://localhost:5173` (landing page) and `http://localhost:5173/app` (live index terminal).

### Run Full Verification Suite

```bash
cd ajey
npm run lint          # ESLint (0 errors, 0 warnings)
npm run typecheck     # Next.js 16 route typegen + tsc --noEmit
npm test              # 55 TypeScript math, CoinGecko & vault-v2 SDK unit tests
npm run build         # Production build (26 routes)

# Rust & Anchor SBF verification (Linux / WSL Ubuntu with Agave 4.4.2 & Anchor 0.31.1):
cargo test --locked --manifest-path protocol/Cargo.toml
cargo-build-sbf --manifest-path protocol/programs/ajey_vault_v2/Cargo.toml
```

**Safety Notice:** Mainnet vault custody is intentionally disabled pending third-party audit; all live on-chain vault transactions run on verified **Solana Devnet**. Market data provided by [CoinGecko](https://www.coingecko.com/en/api?utm_source=ajeymarkets&utm_medium=referral) and [GeckoTerminal](https://www.geckoterminal.com?utm_source=ajeymarkets&utm_medium=referral).
