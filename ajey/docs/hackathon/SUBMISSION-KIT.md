# AjeyMarkets — Superteam Earn Submission Kit & <2:45 Demo Video Script

- **Track:** **Long Tail: Trading & Financial Markets with CoinGecko Data** (`https://superteam.fun/earn/listing/long-tail-trading-and-financial-markets-with-coingecko-data`)
- **Live URL:** `https://ajeymarkets.vercel.app/app` (Landing: `https://ajeymarkets.vercel.app`)
- **GitHub Repo:** `https://github.com/cap-blurr/AJEY-Index`
- **Auditable Hackathon Diff (`Dec 1–15, 2026`):** `https://github.com/cap-blurr/AJEY-Index/compare/pre-hackathon-baseline...main`
- **Solana Devnet Program (`ajey_vault_v2`):** `https://explorer.solana.com/address/EjHrwKTiKvTbCYnCpzK3WSHwG4VA7D5rs7RpnPANqpq?cluster=devnet`

---

## 1. Critical Pre-Submission Vercel Check (30 Seconds)

Ensure these 3 server environment variables are present in **Vercel -> `ajeymarkets` -> Settings -> Environment Variables** (Production):
1. `COINGECKO_API_KEY` *(already active & verified)*
2. `SOLANA_RPC_URL` = `https://api.devnet.solana.com`
3. `DEVNET_OPERATOR_SECRET` = *(copy the 64-byte JSON array from your local gitignored `ajey/protocol/.keys/devnet-operator.json` / `ajey/.env.local`)*
   - Setting `DEVNET_OPERATOR_SECRET` on Vercel unlocks **1-click Judge Constituent Faucet**, **instant JIT SOL Zap fills on user-created indexes**, and **automatic self-healing 24h CoinGecko depth-cap heartbeats** on `https://ajeymarkets.vercel.app/app` throughout the Dec 16–22 judging window!

---

## 2. Tight <2:45 Demo Video Script (Click-by-Click Recording Run-Sheet)

- **0:00–0:20 — The Problem & AjeyMarkets Thesis (`/` -> `/app`)**
  - Open `https://ajeymarkets.vercel.app`, show the Miami podcast hero (*"Don't pick a meme. Own them all."*) for 5 seconds, then click **Enter app** (`/app`).
  - Voiceover: *"Trading single Solana memecoins is a graveyard of active mint authorities, thin LP rugs, and 4% swap churn. AjeyMarkets turns emerging meme narratives into physically backed, risk-capped on-chain index vaults powered by the CoinGecko Analyst API."*

- **0:20–0:55 — Live CoinGecko Discovery, Starter Meme Packs & `API X-Ray` (`Discover & Metas`)**
  - Toggle **`API X-Ray`** ON in the top header so judges immediately see live server-proxied `/onchain/categories` and `/onchain/pools/megafilter` traces (`0` client keys exposed).
  - Point to the **6 Fun Starter Meme Packs** (`$CULT20`, `$DOGPND`, `$CATCBL`, `$TRENCH`, `$AISLOP`, `$META6`), click **`Fresh Launches`** in the Token Screener to show CoinGecko spotting newly launched Solana coins alongside live MCap, 2% pool-depth caps, and SPL/Token-2022 authority gates, then click **`Remix`** on **`Cat Cabal ($CATCBL)`**.

- **0:55–1:35 — 1-Click Custom Meme Index Creation, Pool OHLCV Backtest & Viral Share (`Create Index`)**
  - Click **`Spin Meme Name`** once or twice (`Ramen to Lambo Basket $RAMEN` / `Left Curve Legends $LEFT`), show **Capped `sqrt(MCap)`** weights, `60% Creator / 40% Protocol` fee slider, `53/64` Solana account meter, and the **90D CoinGecko Pool OHLCV Backtest** + optional `GLDx` Gold shock-absorber sleeve.
  - Click **`Launch $TICKER On-Chain (Earn 60% Fees)`**, approve in Phantom/Solflare, and highlight the celebratory **Live On-Chain Viral Share Card** (`Copy Share Link`, `Share on X`, `Copy Solana Blink`).

- **1:35–2:10 — Trading Vaults: 1-Click SOL Zap, 20-Token Atomic Mint & Unstoppable Exit (`Vaults & Trade`)**
  - Click **`Zap SOL / Trade`** into the live vault (or `$CULT20`), execute a **`0.1 SOL` Zap** (escrowed decaying quote -> instant keeper fill + 60% creator fee accrual!), and point out the `1,223 / 1,232`-byte 20-token `v0` + ALT atomic mint and unconditional 2-step `burn_for_claim -> claim_constituents` exit.

- **2:10–2:40 — Dual Live Leaderboards & 5-Role Distributed Admin Security (`Leaderboards` -> `Audit & Security`)**
  - Click **`Leaderboards`** to show **1. Best Performing Creator Indexes** (live CoinGecko 24h & inception ROI + 60% creator fees earned) and **2. Highest Volume Indexes** (tamper-proof on-chain fee odometer).
  - Click **`Audit & Security`** to show **`5 / 5 DISTINCT ROLE KEYS VERIFIED`** on Solana Devnet (`Admin != Guardian != RiskKeeper != Cold Treasury != Blink Host`), exact fee-receiving wallets, and Wallet Concentration Audit. Close under 2:45!

---

## 3. Copy-Paste Superteam Earn Submission Answers

### Short Pitch (1–2 sentences)
AjeyMarkets is a Solana memecoin index & creator-ETF protocol powered by the CoinGecko Analyst API where traders discover surging narratives, launch shareable 5–20 coin physical index vaults in one click (`1,223 / 1,232B` v0+ALT atomic mints), earn 60% creator fees, and compete on live CoinGecko ROI & on-chain volume leaderboards.

### Existing Project Disclosure & Hackathon Diff
AjeyMarkets began with an October 2026 landing page and simulated paper-trading prototype, frozen at git tag `pre-hackathon-baseline` (`73d40d9`). **100% of our CoinGecko Analyst integration, Risk & Allocation Engine, Backtester, `ajey_vault_v2` Anchor smart contract (6 live Devnet vaults + 5-role separated governance + Blinks), Creator Launch flow, and Dual Leaderboards were built from scratch between Dec 1–15, 2026** and can be audited line-by-line at:
`https://github.com/cap-blurr/AJEY-Index/compare/pre-hackathon-baseline...main`
