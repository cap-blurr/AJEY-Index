# AjeyMarkets (`ajey/`) — Next.js 16 App, CoinGecko Pro SDK Engine & `ajey_vault_v2` Anchor Workspace

> Full hackathon submission overview, step-by-step user/judge guide, pre-hackathon vs. hackathon diff breakdown, and architecture diagrams live in the repository root **[`../README.md`](../README.md)**.

- **Live App:** [https://ajeymarkets.vercel.app](https://ajeymarkets.vercel.app) · **Terminal:** [https://ajeymarkets.vercel.app/app](https://ajeymarkets.vercel.app/app) · **Judge Audit Portal:** [https://ajeymarkets.vercel.app/admin](https://ajeymarkets.vercel.app/admin)
- **Hackathon Diff (`Dec 1–15, 2026`):** [`compare/pre-hackathon-baseline...main`](https://github.com/cap-blurr/AJEY-Index/compare/pre-hackathon-baseline...main)
- **Solana Devnet Program (`ajey_vault_v2`):** [`EjHrwKTiKvTbCYnCpzK3WSHwG4VA7D5rs7RpnPANqpq`](https://explorer.solana.com/address/EjHrwKTiKvTbCYnCpzK3WSHwG4VA7D5rs7RpnPANqpq?cluster=devnet)

## Run It Yourself

```bash
npm ci
cp .env.example .env.local
# Set server-only COINGECKO_API_KEY in .env.local (never exposed to browser bundles)
npm run dev
```

Open `http://localhost:5173` (landing), `http://localhost:5173/app` (5-tab market terminal), `http://localhost:5173/zap/cult20` (instant SOL Zap / Blink view), and `http://localhost:5173/admin` (5-role governance & judge read-only audit portal).

## Key Directories

- `lib/coingecko/` — Server-only `@coingecko/coingecko-typescript` (`v9.1.0`) Pro SDK client (`client.ts`), 31 typed endpoints (`endpoints.ts`), Meta Heat + LP-adjusted concentration + Capped `sqrt(MCap)` + 2% pool-depth risk engine (`risk-engine.ts`), binary SPL/Token-2022 mint inspector (`solana-mints.ts`), and survivorship-honest backtester (`discovery.ts`).
- `app/api/cg/` — Server-proxied CoinGecko routes (`regime`, `metas`, `discover`, `backtest`, `cult20-audit`, `wallet-audit`, and Pro WebSocket -> SSE `stream`).
- `protocol/programs/ajey_vault_v2/` — Anchor `0.31.1` physical in-kind meme index vault smart contract (`5..=20` constituents in a single `1,223 / 1,232B` `v0` + ALT tx, daily `k` streaming fee rebase, `60/40` creator/protocol split, decaying-quote `ZapOrder` escrow, unstoppable 2-step `burn_for_claim` exit, and 5-role Separation of Duties).
- `components/lab/` & `components/admin/` — 5-tab terminal UI (`Discover`, `Create`, `Vaults`, `Leaderboards`, `Dashboard`) + `/admin` governance portal.

## Verification Commands

```bash
npm run lint
npm run typecheck
npm test
npm run build
cargo test --locked --manifest-path protocol/Cargo.toml
cargo-build-sbf --manifest-path protocol/programs/ajey_vault_v2/Cargo.toml
```

Market data provided by [CoinGecko](https://www.coingecko.com/en/api?utm_source=ajeymarkets&utm_medium=referral) and [GeckoTerminal](https://www.geckoterminal.com?utm_source=ajeymarkets&utm_medium=referral); risk scores, weights, and backtests are computed by AjeyMarkets.
