# Ajey: liquid culture, composable exposure

## Product implemented

The web app has an index catalog, searchable/paginated constituents, a 1,040-token sample universe, dynamic rule selection, overlapping-index composition, integer-cent allocations, local paper portfolio, wallet connection and explicit devnet transaction signing, live Meteora pool discovery, and isolated paper lending. A separate On-chain screen builds actual wallet-signed devnet transactions against a verified deployment registry. Mainnet transactions are not supported. All example prices, returns and charts are labeled; live pools are a separate surface.

The paper lending flow starts with 10,000 simulated USDC. A dollar of a simulated index allocation issues one illustrative receipt at the entry value. Deposit receipts, borrow up to 35% of collateral value, repay, release collateral, supply USDC or withdraw. The stress slider changes hypothetical NAV and shows the 50% liquidation threshold. Interest and automatic liquidation are intentionally not simulated. These receipts do not establish on-chain ownership.

## Why a Solana program is required

A wallet-held basket and its analytics do not need a new program. A transferable, redeemable share of pooled assets does. Lending those shares also needs escrow, debt accounting, oracle freshness checks and liquidation rules. Meteora supplies liquidity; it does not implement these Ajey ownership and lending semantics.

The term **liquid index token** (iA500, iOG20, etc.) is accurate. An LST represents staked assets and staking rewards; these memecoin baskets do not. A lending supply receipt represents a claim on a lending pool, not a promised return. Markets here do not automatically integrate with Aave or any existing Solana lender.

## Program: `protocol/programs/ajey/src/lib.rs`

### Index custody

- Immutable component list, maximum eight underlying SPL mints per vault.
- Each component defines atomic units backing one whole, six-decimal receipt.
- Minting transfers every component into canonical vault associated token accounts and mints receipts atomically. Inputs round up; redemption outputs round down.
- Redemption burns receipts and returns the specified components atomically. No manager withdrawal path.
- Existing index receipts can be components of a new index. Build bottom-up with multiple transactions. Four layers of eight components have a theoretical 4,096-leaf capacity; this is an architectural bound, **not a tested 4,096-token on-chain deployment**. A parent redemption returns child receipts; the client unwinds those separately. Do not attempt 1,000 transfers in one transaction or one nested CPI call.
- Only classic SPL Token is supported. Token-2022 extensions/transfer fees are deliberately unsupported. Freeze authorities are rejected. Remaining mint-authority and liquidity risks still require admission checks.

### Dynamic membership

The TypeScript engine reselects constituents from fresh observations with cap, liquidity, age and graduation rules. This does not silently change assets backing issued tokens. This initial on-chain program has immutable baskets: publish a new version and offer explicit redemption/re-mint migration. Automatic trading/rebalancing of a live pooled vault is **not implemented**. Production automatic rebalancing needs a separately reviewed oracle/slippage-guarded execution design and clear governance. Do not describe this preview as a live rebalancing fund.

### Lending

- Permissionless isolated markets accept a program-owned Ajey index receipt as collateral and a six-decimal loan mint. A production registry must restrict the quote mint to the intended USDC address; a symbol is not identity.
- Market-PDA-owned canonical collateral and loan reserves. Position ownership and account mint/authority constraints enforced.
- Supply receipts claim a proportional share of accounted cash plus accrued debt. Donations are excluded from accounting to prevent donation-driven share price manipulation.
- Debt shares accrue interest at an immutable per-market APR, not a utilization rate curve. Withdrawals are limited by available cash.
- Borrow limit 35%; liquidation threshold 50%; liquidator bonus 5%. These are experimental constants, not economically calibrated safe settings.
- Repayment uses debt shares and a maximum token payment. Liquidation uses maximum repayment and minimum collateral limits. Exhausted collateral leads to explicit bad debt realization borne by suppliers.
- Oracle updates require the market's immutable oracle signer. Prices use loan-token atomic units per whole index receipt. Maximum age 60 seconds, maximum confidence width 1%; borrowing and liquidation use price minus confidence. Repayment, collateral addition and debt-free withdrawals remain available without a fresh price.
- **This is a trusted publisher oracle**, not a decentralized oracle. An authorized signer can publish a false price and cause loss. No production oracle publisher, indexed NAV feed, keeper or liquidation service is included.

## Meteora integration

`app/api/pools/route.ts` calls the official read-only DLMM Data API with bounded pagination, timeout, schema validation and explicit error states. It does not pass pool data off as index performance or infer memecoin eligibility from pool names.

`integrations/meteora/adapter.ts` uses the official SDK to validate a pool's input/output mints, obtain a full-fill quote with slippage protection and build an unsigned transaction. It neither signs nor submits. It has a separate package and is not imported by hosted Next.js request handlers. The app does not yet call this adapter to buy constituent baskets.

A production transaction coordinator must persist every intent/signature, re-fetch prices and state between transactions, enforce quote expiry and price impact, simulate before signing, reserve fees/rent, handle partial completion, recover dust and never silently retry an uncertain submitted transaction. Obtaining all constituents and minting a receipt are separate flows; only the in-kind mint is atomic.

## Production gaps and required validation

The supplied source is a development implementation. It has undergone internal implementation review, not an independent audit. Public deployment status is recorded in `config/devnet.json`; it is not offered as a real-money custody/lending service. Local-validator lifecycle checks pass, including mint/redemption, supply, borrowing, rejection cases, liquidation, repayment and withdrawal. Before real deposits: expanded adversarial integration tests and fuzzing; real network simulation and transaction size/compute measurements; pool/mint admission and liquidity stress calibration; robust NAV pricing resistant to thin-pool manipulation; liquidation infrastructure and insolvency scenarios; version migration/rebalance execution; multisig upgrade controls and incident response; independent security review. Do not turn on deposits by changing a UI flag.

## Primary references checked

- [Meteora official DLMM SDK](https://github.com/MeteoraAg/dlmm-sdk)
- [Meteora official API overview](https://github.com/MeteoraAg/docs/blob/main/developer-guides/dlmm/api-reference/overview.mdx)
- [Meteora SDK reference](https://github.com/MeteoraAg/docs/blob/main/developer-guides/dlmm/typescript-sdk/reference.mdx)
- [Solana transaction pipeline and packet limits](https://solana.com/docs/core/transactions/transaction-pipeline)
