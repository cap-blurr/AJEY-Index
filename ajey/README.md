# Ajey — Own the meme market.

A synthwave Solana index application with redeemable basket receipts, isolated lending, and live Meteora pool discovery.

Live: https://ajeymarkets.vercel.app (terminal at [/app](https://ajeymarkets.vercel.app/app)). The Vercel project `ajeymarkets` deploys every push to `main` from this repository.

```sh
npm ci
npm run dev
```

Open http://localhost:5173 for the AjeyMarkets landing page and http://localhost:5173/app for the market terminal. Next.js 16 / React 19 / TypeScript / Anchor 0.31.1. Vercel project root: `ajey` in the parent repository.

The landing page lives in `app/(landing)` and `components/landing` (GSAP ScrollTrigger + Lenis). All of its copy is in `lib/landing/copy.ts`, and its images are in `public/landing` (see `docs/brand/image-shot-list.md`).

## Implemented

- Six sample indexes, searchable/paginated constituents, 1,040-token composition, dynamic selection rules and deduplicated allocations.
- Clearly labeled paper portfolio and lending simulator, including collateral, borrow limits, repayment and stress scenarios.
- Live Meteora DLMM discovery; a separate official-SDK adapter for unsigned, slippage-limited swap construction.
- A real Solana program for atomic in-kind receipt mint/redemption, nested receipt baskets, isolated lending supply shares, interest, collateral, repayment and liquidation.
- **On-chain** interface using wallet signatures, actual account balances, BigInt amounts, simulation, network/account checks, saved transaction signatures and confirmation recovery.
- Fixed devnet faucet/NAV templates with a separate operator; repeatable deployment/bootstrap scripts, CI, deployment cost estimates and an internal security review.

The registry at `config/devnet.json` reports whether public devnet deployment is complete. Transactions fail closed until deployed and enabled. Catalog/paper data remain samples even after the separate devnet market goes live.

**Mainnet deposits are disabled.** Index receipts are liquid index tokens, not LSTs: no staking strategy is included. On-chain baskets have immutable quantities and at most eight direct components; dynamic thousand-token rebalancing, production NAV pricing, automatic Meteora basket purchases, liquidation operations and independent auditing remain required for a real-money launch.

## Validate

```sh
npm run lint
npm run typecheck
npm test
npm run build
cargo test --locked --manifest-path protocol/Cargo.toml
cargo-build-sbf --manifest-path protocol/programs/ajey/Cargo.toml
```

See [deployment instructions](docs/DEPLOYMENT.md) for validator integration checks and devnet setup. The separate Meteora adapter is in `integrations/meteora` with its own package/lockfile.

- [Architecture and exact product boundaries](docs/ARCHITECTURE.md)
- [Internal security review and unresolved findings](docs/AUDIT.md)
- [Measured deployment costs](docs/COSTS.md)
- [Validation evidence](docs/VALIDATION.md)

### Live market terminal

Explore now includes Station-generated AJ 500 / Culture 20 / Next Up compositions with actual Solana mints, Jupiter prices, tokenized ETF exposure, Jupiter perpetuals and the SOL options chain from Deribit. The quote preview routes to Jupiter for wallet review. The old generated catalog is explicitly separated into Sandbox. See [live-market methodology and integration boundaries](docs/LIVE-MARKETS.md). The hourly Station workflow saves artifacts with read-only repository permissions; it cannot publish new compositions itself.
