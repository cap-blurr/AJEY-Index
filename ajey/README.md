# AjeyMarkets — Don't Pick a Meme. Own Them All.

> **Built for the Long Tail Hackathon: Trading & Financial Markets with CoinGecko Data (Dec 1–15, 2026)**
> - **Live Production App:** [https://ajeymarkets.vercel.app](https://ajeymarkets.vercel.app) · **Market Terminal:** [https://ajeymarkets.vercel.app/app](https://ajeymarkets.vercel.app/app)
> - **100% Auditable Hackathon Diff (Dec 1–15, 2026):** [`compare/pre-hackathon-baseline...main`](https://github.com/cap-blurr/AJEY-Index/compare/pre-hackathon-baseline...main)
> - **Solana Devnet Vault v2 Program (`ajey_vault_v2`):** [`EjHrwKTiKvTbCYnCpzK3WSHwG4VA7D5rs7RpnPANqpq`](https://explorer.solana.com/address/EjHrwKTiKvTbCYnCpzK3WSHwG4VA7D5rs7RpnPANqpq?cluster=devnet)
> - **Full End-to-End Architecture & Mainnet Readiness Spec:** [`docs/hackathon/END-TO-END-ARCHITECTURE-SPEC.md`](docs/hackathon/END-TO-END-ARCHITECTURE-SPEC.md)

AjeyMarkets turns Solana's chaotic single-coin memecoin casino into **risk-screened, physically backed, creator-monetized meme index vaults** powered by the **CoinGecko Analyst API** and **Anchor `0.31.1` (`ajey_vault_v2`)**.

---

## Visual Product Walkthrough

### 1. CoinGecko Live Meta Discovery & Starter Meme Packs (`API X-Ray` Enabled)
![Discover and Starter Meme Packs](docs/hackathon/visuals/01-starter-metas-discovery.svg)

### 2. 1-Click Custom Meme Index Studio, Pool OHLCV Backtester & 60/40 Creator Launch
![Create Index and Backtest Studio](docs/hackathon/visuals/02-create-backtest-60-40.svg)

### 3. Dual Live Leaderboards: Best Performing Creator Indexes & Highest Volume
![Dual Live Leaderboards](docs/hackathon/visuals/03-dual-leaderboards.svg)

### 4. Distributed 5-Role Admin, Fee-Receiving Wallets & Non-Custodial Solvency
![Distributed 5-Role Security Architecture](docs/hackathon/visuals/04-distributed-5-role-security.svg)

---

## Quick Start & Environment Variables

```bash
npm ci
cp .env.example .env.local
# Add COINGECKO_API_KEY in .env.local (server-only; never exposed to client bundles)
npm run dev
```

Open `http://localhost:5173` (landing page) and `http://localhost:5173/app` (terminal).

| Variable (`.env.example`) | Scope | Purpose |
|---|---|---|
| `COINGECKO_API_KEY` | Server-only | Authenticates `/api/cg/*` & `/api/v2/baskets` against CoinGecko Pro/Analyst API (`x-cg-pro-api-key`). |
| `SOLANA_RPC_URL` | Server-only | Solana Devnet RPC (`https://api.devnet.solana.com`). |
| `SOLANA_MAINNET_RPC_URL` | Server-only | Read-only Mainnet RPC for live SPL vs. Token-2022 extension & authority inspection. |
| `DEVNET_OPERATOR_SECRET` | Server-only (Optional) | Enables 1-click Judge Devnet Constituent Faucet (`/api/devnet/v2-faucet`), JIT SOL Zap auto-fill (`/api/devnet/v2-zap-fill`), and self-healing 24h CoinGecko depth-cap heartbeats. |

---

## How CoinGecko API is Used

- **Live Meta Radar (`/api/cg/metas`):** `GET /onchain/categories` -> computes **Meta Heat (`0–100`)** from 1h/6h volume acceleration, pool reserve depth, and 24h trades.
- **New & Breakout Meme Screener (`/api/cg/discover`):** `GET /onchain/pools/megafilter`, `/networks/solana/new_pools`, `/trending_pools`, `/categories/{id}/pools`, `/search/pools`, and `/tokens/{mint}/info` -> discovers fresh launches and trending runners while filtering out active `mint_authority`, `freeze_authority`, honeypots, and unsafe Token-2022 extensions.
- **Live Vault NAV, 24h Leaderboard Returns & 2% Pool-Depth Supply Caps (`/api/v2/baskets`):** `GET /onchain/networks/solana/tokens/multi/{mints}`, `/onchain/simple/networks/solana/token_price/{mints}`, and `/simple/price?ids=solana` -> values all 6+ Devnet vaults in real time, computes exact fixed-unit 24h basket returns for the **Best Performing Creator Indexes** leaderboard, prices SOL Zaps & Solana Blinks, and updates 24h expiring 2% pool-depth caps.
- **Survivorship-Honest OHLCV Backtester (`/api/cg/backtest`):** `GET /onchain/networks/solana/pools/{pool}/ohlcv/day` -> replays fixed-unit basket returns net of daily `k` decay alongside tokenized RWA shock-absorber sleeves (`GLDx`, `SGOVx`, `SPYx`, `SOL`).
- **Attribution:** Displays official hyperlinked [Data provided by CoinGecko](https://www.coingecko.com/en/api?utm_source=ajeymarkets&utm_medium=referral) and [On-chain data provided by GeckoTerminal](https://www.geckoterminal.com?utm_source=ajeymarkets&utm_medium=referral) badges across every data workspace and labels all derived metrics *"Computed by AjeyMarkets"*.

---

## How Solana is Used (`ajey_vault_v2`)

- **Zero-Oracle Physical Vaults (`protocol/programs/ajey_vault_v2/src/lib.rs`):** Every share claims exact physical units `u_i = b_i * k` across `5..=20` classic SPL + metadata-only Token-2022 tokens (`CULT20` 20-token atomic mint fits in **`1,223 / 1,232` bytes** via `MessageV0` + Address Lookup Table `5SDXjCASn5DWspbXmuo53k4vy9xUxPZWYH77t4nCxjFn`).
- **60/40 Creator Revenue Share & Vault-Side `k` Rebase:** Shares remain standard non-rebasing SPL tokens while `k_scale` decays daily (`1e18` precision) and `distribute_fees` mints `60%` of accrued fee shares directly to `ATA(basket.creator)` and `40%` to `ATA(config.treasury)`.
- **Unstoppable 2-Step Exit & 5-Role Separation of Duties:** `burn_for_claim -> claim_constituents` bypasses all pause/expiry flags, zero admin vault-drain instructions exist, and `GovernanceConfig` enforces 5 distinct public keys on-chain (`Admin != Guardian != RiskKeeper != Treasury != HostFeeRecipient`) with 2-step admin handover.

---

## Validate

```bash
npm run lint
npm run typecheck
npm test
npm run build
cargo test --locked --manifest-path protocol/Cargo.toml
cargo-build-sbf --manifest-path protocol/programs/ajey_vault_v2/Cargo.toml
```
