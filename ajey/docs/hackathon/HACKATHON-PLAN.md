# AjeyMarkets — Long Tail Hackathon Master Plan (Dec 1–15, 2026)

- **Hackathon:** Long Tail: A CoinGecko API Hackathon on Solana (`https://superteam.fun/earn/hackathon/long-tail`)
- **Target Track:** **Trading & Financial Markets** (`https://superteam.fun/earn/listing/long-tail-trading-and-financial-markets-with-coingecko-data`)
  - Track lens: *"Are the numbers right, and is the risk handled?"*
  - 1st place: $3,000 USDC + 1-year CoinGecko Lite plan ($5,988)
- **Submission Deadline:** Dec 15, 2026, 23:59 UTC (target internal ship: Dec 15, 20:00 UTC)
- **Winners Announced:** Dec 22, 2026

---

## 1. Existing-Project Separation & Judge Verification Protocol

Because AjeyMarkets had an existing landing page, reference terminal, and 8-component devnet prototype prior to Dec 1, 2026:

1. **Git Baseline:** Commit `73d40d9` (7 Oct 2026) is frozen as annotated tag `pre-hackathon-baseline`.
2. **Feature Branch:** All hackathon work (Dec 5–15) is committed on `hackathon/long-tail-dec-2026` and compared cleanly via `compare/pre-hackathon-baseline...main`.
3. **Isolated Directories Built During the Hackathon:**
   - `ajey/lib/coingecko/` — server-only CoinGecko Pro/Analyst client, typed Zod endpoints, Solana SPL/Token-2022 inspector, v2 risk/weighting/capacity engine
   - `ajey/app/api/cg/` — server API proxies (`/api/cg/status`, `/api/cg/cult20-audit`, plus Pillars 2–4 routes)
   - `ajey/components/lab/` — Risk Lab, Survivorship-Honest Backtester, RWA Sleeve, Wallet Audit, Live Compose
   - `ajey/app/api/actions/` — Solana Actions / Blinks for custom baskets
   - `ajey/protocol/programs/ajey_vault_v2/` — v2 Basket Vault Anchor program (recipe multiplier `k`, atomic in-kind mint <=20 names, burn-then-claim, expiring supply cap, 60/40 creator splitter, zap escrow)
4. **In-App API X-Ray Toggle:** Every new screen includes an X-Ray drawer showing exact CoinGecko Analyst endpoints (`_xray`) vs. AjeyMarkets computed formulas.

---

## 2. Four Integrated Product Pillars

1. **Pillar 1 — CoinGecko Risk Gate, Registry & Depth-Derived Supply Cap Engine**
   - Uses `/onchain/pools/megafilter`, `/tokens/{addr}/info`, `/tokens/{addr}/top_holders`, `/tokens/{addr}/pools`, `/tokens/{addr}/top_traders` + Solana RPC mint inspection (`SPL` vs `Token-2022`).
   - Computes LP-adjusted Top-10 concentration, 64-account atomic mint budget, per-token 2% depth capacity budget, and Redeem-Only circuit breakers.
2. **Pillar 2 — Survivorship-Honest Basket Backtester & Cross-Asset RWA Sleeve Lab**
   - Uses `/onchain/networks/solana/pools/{pool}/ohlcv/day|hour`, `/coins/{id}/market_chart/range`, `/rwas/markets`, `/rwas/{id}`, `/rwas/{id}/market_chart`, `/derivatives/underlyings`.
   - Compares Single Coin vs. Equal vs. Cap Weight vs. Capped `sqrt(mcap)` (10% cap) vs. CULT20 + Tokenized RWA (`SPYx`/`GLDx`/`SGOVx`) defensive sleeve, including dead/rugged tokens, turnover, slippage, and `k` fee drag.
3. **Pillar 3 — "Casino vs. Basket" Solana Wallet Risk & Slippage Audit**
   - Uses `/onchain/wallets/{addr}/balances`, `/pnl`, `/wallets/{addr}/trades` + pool OHLCV at trade timestamps.
   - Measures wallet concentration, rug risk, hidden swap slippage vs. pool mid, and counterfactual CULT20 return (plus 3 preset Solana wallets for zero-friction judge testing).
4. **Pillar 4 — Ajey Vault v2 (Solana Devnet) + Live Compose & Solana Blinks**
   - Deploys `ajey_vault_v2` to Solana devnet with atomic mint (<=20 names), `k` daily fee accrual, burn-then-claim exit, expiring supply cap, 60/40 creator fee split, escrowed Zap orders, and `/api/actions/basket/[id]` Solana Blinks + WebSocket live NAV.

---

## 3. 10-Day Sprint & Build-in-Public Schedule

| Day | Date | Engineering Milestone | Daily X Post (`@coingecko_api @superteam`) |
|---|---|---|---|
| 1 | Dec 5 | Freeze baseline tag, CoinGecko SDK + proxy, CULT20 SPL/Token-2022 & depth audit, daily automation | Top 20 Solana memes audit: SPL vs Token-2022 & real pool depth vs mcap |
| 2 | Dec 6 | Risk Gate UI, LP-adjusted Top-10 concentration, 64-account tx meter, supply caps, API X-Ray | Why mcap indexes break on memes + live depth-cap & 64-account meter |
| 3 | Dec 7 | Survivorship-honest pool OHLCV backtester (`Equal` vs `Cap` vs `Capped sqrt(mcap) 10%`) | Backtest proof: capped `sqrt(mcap)` cuts half-loss odds & turnover |
| 4 | Dec 8 | Cross-asset RWA sleeve (`SPYx`/`GLDx`/`SGOVx`), RWA premium/discount tracker, funding regime | Pairing CULT20 with tokenized Gold/T-Bills via CoinGecko RWA API |
| 5 | Dec 9 | Casino vs. Basket Solana wallet risk & hidden slippage audit + 3 preset wallets | Real Solana wallet hidden slippage & counterfactual CULT20 audit |
| 6–7 | Dec 10–11 | Build & local-test `ajey_vault_v2` Anchor program (`k`, atomic mint, burn-then-claim, caps, zap) | Moving rebase into the vault (`u_i = b_i * k`) for DeFi composability |
| 8 | Dec 12 | Deploy `ajey_vault_v2` to Devnet, wire On-Chain Desk + Live Compose + Solana Blinks + WebSocket | Live on Devnet: atomic mint, `k` accrual, burn-then-claim & Blinks |
| 9 | Dec 13 | End-to-end hardening, key-leak/attribution audit, tests, README & 4 screenshots | Full architecture & API X-Ray walkthrough |
| 10 | Dec 14–15 | Record <3m demo video, clean-clone judge verification, Vercel deploy, submit by 20:00 UTC | Final demo video + live app + 10-day build recap |

---

## 4. Mandatory Attribution & Key Hygiene Checklist

- [ ] `COINGECKO_API_KEY` stored only in `.env.local` and Vercel server secrets (never client bundles, never committed).
- [ ] All CoinGecko REST/WebSocket calls proxied via server routes (`/api/cg/*`).
- [ ] Coin/RWA/Derivatives panels display `"Data provided by CoinGecko"` + official SVG linked to `https://www.coingecko.com/en/api?utm_source=ajeymarkets&utm_medium=referral`.
- [ ] On-chain pool/wallet/OHLCV panels display `"On-chain data provided by GeckoTerminal"` + official SVG linked to `https://www.geckoterminal.com?utm_source=ajeymarkets&utm_medium=referral`.
- [ ] All derived scores, capacity caps, and verdicts explicitly labeled `"Computed by AjeyMarkets"`.
- [ ] README includes setup steps, `.env.example`, `"How CoinGecko API is used"`, `"How Solana is used"`, git compare URL, and 2–4 screenshots.
