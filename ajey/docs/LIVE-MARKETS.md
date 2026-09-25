# Live indexes and markets

The default Explore view uses actual Jupiter token metadata and prices. The former generated catalog is confined to the explicitly named Sandbox and paper portfolio/lending tools. No simulated chart appears in the live terminal.

## AJ 500 methodology (ajey-meme-v1)

The initial Station run at 2026-09-25T22:10:16.204Z normalized 2,663 priced tokens from Jupiter's verified universe. Of these, 203 passed the meme, market-cap, liquidity, authority and freshness filters. The initial AJ 500 therefore contains **203 actual mints**, not 500 fabricated entries. Culture 20 contains 20; Next Up contains 100.

At each monthly UTC selection, require Jupiter verification and meme classification, at least $100k reported market cap and $25k reported liquidity, mint/freeze authorities explicitly disabled, no `audit.isSus` field, and a token update no more than 15 minutes old. Rank by reported market cap, break ties by mint. Select up to 500 (AJ 500), 20 (Culture 20), or 100 below $100m (Next Up). These are provider assertions, not independent token audits. Concentration, manipulation and liquidity-quality risks remain.

Equal dollar allocations establish fixed constituent quantities. The initial level is 1,000 points. Between rebalances, the level is `sum(quantity * current price)`; weights drift with price. The table always discloses weights at the last rebalance. A new month uses the preceding portfolio value to size the next composition, preserving level continuity. Floating-point arithmetic is for a reference index only, never SPL-token settlement or lending collateral.

If any constituent price is absent or older than 15 minutes, the current full index level and current weights are withheld. The last complete observation is displayed with its timestamp. Constituents are never silently discarded or reweighted to fill a data gap. Long-tail memes trade infrequently, so this strict policy can withhold AJ 500's current level often. That is an operational limitation, not a valid reason to present stale prices as a live collateral oracle.

A reference index is not a funded vault, regulated ETF, issued receipt token, futures contract or option. The existing devnet vault/lending deployment gate remains unchanged. Mainnet receipt issuance, dynamic custody rebalancing, keeper operations, and independently secured NAV remain outstanding. The current on-chain program supports at most eight direct components; this 203-constituent off-chain index is not an assertion that those assets can settle atomically in that program.

## Live venues

- **Jupiter Tokens V2:** `GET https://api.jup.ag/tokens/v2/tag?query=verified`. Schema validation, deduplication by mint, finite positive prices, actual update timestamps. Optional server-only `JUPITER_API_KEY`; keyless access is supported at lower limits. Process-local coalescing and a 60-second cache reduce load; multi-region deployments still need provider quota planning.
- **Jupiter Swap V2:** `GET /swap/v2/order`, fixed USDC input and verified output mint, bounded 1–10,000 USDC input. Actual route preview with no `taker`; no transaction is created or broadcast. Users continue to Jupiter and review/sign a new executable quote. Buying a constituent does not mint a receipt.
- **Meteora:** existing live DLMM pools and isolated official SDK adapter. Aggregator routes may use Meteora, but the UI does not promise every quote uses it.
- **Tokenized ETF exposure:** exact mint allowlist for SPYx, QQQx, GLDx, IWMx and SGOVx; only valid returned assets display. Quotes are token prices, not underlying ETF NAV. Issuer terms and transfer controls apply; these products are not issued by Ajey. Current live response provides four of the five configured products.
- **Jupiter perpetuals:** SOL, BTC and ETH via the official CLI's `perps-api.jup.ag/v2/market-stats` integration. Trading links go to Jupiter. No AJ 500 perpetual is claimed to exist.
- **SOL options:** Deribit USDC book summaries joined to active instrument definitions. Actual strikes, expiry timestamps, calls/puts, bid/ask, IV and open interest; no Black–Scholes values substituted for executable bids. Quotes older than 90 seconds and missing sides display a dash. This is an external centralized venue, not Solana wallet settlement. AJ 500 options are not listed.

## Station processing

`processing/` pins published `station-signal` and `station-adapter-sqlite` 3.0.0. `npm ci && npm run snapshot` launches an isolated signal with timeout/retries, persistent SQLite job state and atomic JSON publication. Set `AJEY_DATA_DIR` to the intended artifact directory. Jobs need outbound Jupiter API access, no wallet or deployer key.

The hosted `Process index observations` workflow runs hourly with **contents: read**, saves the composition/observation and SQLite run state as artifacts, and cannot commit, push or deploy. Each hosted run starts from the released composition. Artifacts are not automatically merged into frontend history. Locally, repeated processing against the same data directory preserves up to 2,160 observations.

Automatic approval review rejected an earlier design granting scheduled repository write access. That design was not installed. Continuous publication to the repository remains unapproved; a new frontend composition is published through a reviewed release. The current frontend uses the committed Station-generated composition and refreshes its marks independently.

## Validation and review

24 TypeScript tests pass, including eight added index-accounting tests covering finite input validation, membership and quantity persistence, 500-member allocation, monthly continuity, missing/stale prices, partial discovery, underfilled baskets and duplicate holdings. Production build, lint and type checking pass. Live endpoint smoke tests returned three perpetuals, 716 SOL option instruments, four tokenized ETF products, real index mints and a Jupiter quote for BONK.

Security review: all upstream JSON passes narrow schemas; metadata renders as React text; images only load HTTPS and use no-referrer; public routes use fixed upstream hosts; API keys remain server-side; quote request limits and input bounds prevent arbitrary upstream proxying. Quote previews never sign, fund or broadcast transactions. Existing contract audit findings remain in AUDIT.md. This is an internal review, not an independent audit.

## Primary documentation

- [Jupiter Tokens API](https://developers.jup.ag/docs/tokens/index.md)
- [Jupiter Swap order and execute](https://developers.jup.ag/docs/swap/order-and-execute.md)
- [Official Jupiter perps client](https://github.com/jup-ag/cli/blob/main/src/clients/PerpsClient.ts)
- [Deribit public market summaries](https://docs.deribit.com/api-reference/market-data/public-get_book_summary_by_currency)
- [Station signals](https://station.dterminal.net/docs/signals.md)
- [xStocks issuer](https://xstocks.com/)
