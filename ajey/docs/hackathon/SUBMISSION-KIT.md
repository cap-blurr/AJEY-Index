# AjeyMarkets — Superteam Earn Submission Kit & <2:45 Demo Video Script

- **Primary Track:** **Long Tail: Trading & Financial Markets with CoinGecko Data** (`https://superteam.fun/earn/listing/long-tail-trading-and-financial-markets-with-coingecko-data`)
- **Live URL:** `https://ajeymarkets.vercel.app` (Terminal: `https://ajeymarkets.vercel.app/app` · Direct Zap: `https://ajeymarkets.vercel.app/zap/cult20` · Judge Governance Audit: `https://ajeymarkets.vercel.app/admin`)
- **Public GitHub Repo:** `https://github.com/cap-blurr/AJEY-Index`
- **Auditable Hackathon Diff (`Dec 1–15, 2026`):** `https://github.com/cap-blurr/AJEY-Index/compare/pre-hackathon-baseline...main`
- **Solana Devnet Program (`ajey_vault_v2`):** `https://explorer.solana.com/address/EjHrwKTiKvTbCYnCpzK3WSHwG4VA7D5rs7RpnPANqpq?cluster=devnet`

---

## 1. Tight <2:45 Demo Video Script (Updated for Current 5-Tab UI + `/admin`)

- **0:00–0:20 — The Problem & Dual-Track Thesis (`/` -> `/app/discover`)**
  - Open `https://ajeymarkets.vercel.app`, scroll briefly past the Miami hero to the **Dual-Track How It Works** (**Trade Any Basket: SOL -> Basket -> SOL** & **Create & Earn 60% Paid in SOL**) + **Django & Porky's Old Trenches vs. AjeyMarkets** comparison, then click **Enter app**.
  - Voiceover: *"Trading single Solana memecoins is a graveyard of active mint authorities, thin-LP rugs, and 15-swap churn. AjeyMarkets turns emerging meme metas into physically backed, risk-capped on-chain index vaults powered by the CoinGecko Pro SDK and WebSocket."*

- **0:20–0:55 — Live CoinGecko Discovery, 3D Coverflow Packs & `API X-Ray` (`/app/discover`)**
  - Click **`API X-Ray`** ON in the top header so judges see live server-proxied `@coingecko/coingecko-typescript` traces (`/global/fear_and_greed_chart`, `/onchain/categories`, `/onchain/pools/megafilter` — `0` client keys exposed).
  - Highlight the **Global Regime & News** bar, swipe the **3D Focus Coverflow** across the **6 Live Starter Meme Packs** (`$CULT20`, `$CATCBL`, `$DOGPND`, `$TRENCH`, `$AISLOP`, `$META6`) and **Surging On-Chain Narratives** (glowy Meta Heat semi-rings), show **Breakout Runners / Fresh Launches** with 7d Holder Conviction + LP Rug Alerts + 2% pool-depth caps, and click **`Remix`** on **`Cat Cabal ($CATCBL)`**.

- **0:55–1:35 — Arcade Spin Wheel, Survivorship-Honest OHLCV Backtest & 1-Sig Launch (`/app/create`)**
  - Spin the **1-Meme Arcade Roulette Wheel** once to add a screened runner, click **`Spin Meme Name`**, point out **Capped `sqrt(MCap)`** weights (`Effective N >= 4.0`), `60% Creator / 40% Protocol` fee split, and the **90D CoinGecko OHLCV Y-Axis Backtester** (with *Exclude Best/Worst* toggle + `GLDx` RWA shock-absorber sleeve).
  - Click **`Launch $TICKER On-Chain (Earn 60% Fees)`**, sign once in Phantom (Devnet), and show the live **Viral Launch Card** (`/zap/[id]`, X dynamic PNG card `/og/vault/[id]`, and Solana Blink).

- **1:35–2:10 — 1-Click Buy with SOL, Sell to SOL & 20-Token Atomic Custody (`/app/vaults` -> `/zap/cult20`)**
  - Open **`Vaults`** (or `$CULT20`), execute a **`0.05 SOL` Buy with SOL** (escrowed decaying-quote `ZapOrder` -> instant fill + real-time CoinGecko WebSocket price ticks), show **Sell to SOL** (1-click atomic unwind back to SOL), and point out the `1,223 / 1,232`-byte 20-token (`19 SPL + 1 Token-2022`) `v0` + ALT physical mint & unstoppable 2-step `burn_for_claim` exit.

- **2:10–2:42 — Dual Leaderboards, Creator SOL Payouts & 5-Role Judge Audit (`/app/leaderboards` -> `/app/dashboard` -> `/admin`)**
  - Click **`Leaderboards`** (`Best Performing Creator Indexes` + `Highest Volume`), click **`Dashboard`** to show live holdings + **`Claim SOL`** creator fee payouts, then click **`Protocol Admin` (`/admin`) -> `Judge Read-Only Audit Mode`** to show **`5 / 5 DISTINCT ROLE KEYS VERIFIED`** on Solana Devnet. Finish under `2:45`!

---

## 2. Exact Copy-Paste Answers for Superteam Earn Submission Form

See root `README.md` or copy directly below:

- **Link to Your Submission:** `https://ajeymarkets.vercel.app`
- **Public GitHub repository:** `https://github.com/cap-blurr/AJEY-Index`
- **Project name and one-line pitch:** `AjeyMarkets — Risk-screened Solana memecoin index vaults & creator ETFs powered by CoinGecko Pro SDK + WebSocket: zap SOL into 5–20 coin baskets in 1 click, cash out to SOL anytime, or launch your own meme index to earn 60% of fees in SOL.`
- **What role does Coingecko API play in your project?** `CoinGecko is our core intelligence, pricing, and risk engine across 31 server-only @coingecko/coingecko-typescript Pro SDK endpoints + 1 Pro WebSocket stream (OnchainSimpleTokenPrice -> SSE), inspectable live via our header "API X-Ray" toggle (<=5m ephemeral cache, 0 client keys exposed). It powers: (1) Global Market Regime & News (/global, /fear_and_greed_chart, /search/trending, /news); (2) Solana Narrative Meta Heat (0-100) & Breakout/Fresh Launch discovery (/onchain/categories, /categories/{id}/pools, /pools/megafilter with good_gt_score, /new_pools, /trending_pools, /search/pools); (3) Multi-layer Rug, Holder Conviction & LP-Drain screening (/tokens/{mint}/info, /top_holders, /holders_chart, /pools/{pool}/liquidity_events) + Adaptive Capped sqrt(MCap) sizing; (4) Live Vault NAV, 24h Leaderboard ROI, SOL Zap/Blink/OG card pricing & 24h expiring 2% pool-depth TVL supply caps (/tokens/multi, /simple/networks/solana/token_price); (5) Survivorship-honest multi-pool + tokenized RWA (GLDx/SGOVx/SPYx) OHLCV backtesting (/tokens/{mint}/ohlcv/day with include_inactive_source=true, /pools/{pool}/ohlcv/day, /rwas/{id}/market_chart); and (6) Solana Wallet Churn & PnL Audits (/onchain/wallets/{addr}/balances, /pnl, /trades).`
- **How does your project use Solana?** `We engineered and deployed ajey_vault_v2 (Anchor 0.31.1, Program ID: EjHrwKTiKvTbCYnCpzK3WSHwG4VA7D5rs7RpnPANqpq) live on Solana Devnet with 6 seeded meme index vaults ($CULT20, $CATCBL, $TRENCH, $DOGPND, $AISLOP, $META6) plus permissionless 1-signature user vault creation via Keeper ALT. Each share is physically backed in-kind by 5-20 SPL + metadata-only Token-2022 tokens (fitting a 20-token atomic physical mint into 1,223/1,232 bytes via MessageV0 + Address Lookup Table, proven in tx 3i93NwZf...). Traders buy any basket in 1 click with SOL via decaying-quote ZapOrder PDAs, cash back out to SOL atomically, or exit unconditionally via 2-step burn_for_claim -> claim_constituents (immune to pause/cap expiry). Daily vault-side k_scale fee rebase + mint/redeem fees split 60% to creators (claimable in SOL on /app/dashboard) and 40% to treasury. Every vault exports a Solana Action/Blink (/actions.json -> /api/actions/basket/[id]) and /zap/[id] card, secured by 5 distinct on-chain governance keys (Admin != Guardian != RiskKeeper != Treasury != HostFeeRecipient) auditable at /admin.`
- **Any feedback on building with Coingecko API?** `The @coingecko/coingecko-typescript v9 SDK + Analyst Onchain endpoints made building institutional-grade guardrails for long-tail Solana memes remarkably fast. Specifically, /onchain/networks/solana/tokens/{address}/ohlcv/{timeframe} with include_inactive_source=true solved PumpSwap-to-Raydium/Meteora migration gaps in our backtester, while combining /holders_chart + /pools/{pool}/liquidity_events gave us clean conviction vs. LP-drain signals. Two small wishlist items: (1) adding ISO vs. Unix timestamp normalization in the TypeScript SDK types for holders_chart tuples, and (2) optional network=solana server-side filtering directly on /onchain/categories so multi-chain narratives return Solana-only reserve/volume rollups out of the box.`
- **Anything Else?** `Live Terminal (no wallet needed): https://ajeymarkets.vercel.app/app | Direct $CULT20 SOL Zap: https://ajeymarkets.vercel.app/zap/cult20 | Read-Only Judge Governance Audit: https://ajeymarkets.vercel.app/admin | Existing-Project Disclosure: Pre-hackathon Oct 2026 landing/paper baseline is tagged at pre-hackathon-baseline (73d40d9); 100% of our CoinGecko Pro SDK/WebSocket engine, Risk/Backtest engine, ajey_vault_v2 Anchor program, 6 Devnet vaults, SOL-in/SOL-out Zaps, SOL creator payouts, Solana Blinks, and 5-tab UX (463+ files, +37,800+ lines) were built Dec 1-15, 2026: https://github.com/cap-blurr/AJEY-Index/compare/pre-hackathon-baseline...main`
