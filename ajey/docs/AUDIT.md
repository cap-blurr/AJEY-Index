# Ajey internal security review

**Review date:** 25–26 September 2026. **Disposition: suitable for continued devnet testing; NOT approved for real deposits.** This is a source review and executed test report by the implementation agent, not an independent audit, economic certification, or guarantee that no other defects exist.

## Scope

Anchor index and lending program; integer arithmetic; custody/account constraints; browser transaction construction/signing/reconciliation; public API boundary; dependency advisories; deployment and secret handling. Live third-party Meteora/Solana implementations and the user's wallet extension were not audited. Mainnet markets, 1,000-token settlement, and independent liquidation infrastructure were not deployed or tested.

## Fixed findings

| ID | Severity | Finding and correction | Evidence |
|---|---|---|---|
| A-01 | High | Rounding collateral seizure upward let very small liquidations receive collateral worth more than repayment plus 5%. Replaced nested ceilings with a single checked u128 operation rounding down; zero-output liquidation fails. | Rust regression across dust amounts/prices; validator liquidation lifecycle. |
| A-02 | Medium | Supplier minting lacked a caller minimum share output. Added `min_shares` and atomic rejection. | Validator checks receipt minimum and unchanged token balance after rejection. |
| A-03 | Medium | Freezable constituent/loan tokens could strand redemption or repayment. Admission now rejects a non-null freeze authority and rejects identical loan/collateral mints. | Validator rejects freezable basket; account constraints reviewed. |
| A-04 | Medium | Repeated tiny accruals could discard fractional interest. Interest numerator remainder persists between accruals and resets when all debt is repaid. | Rust fractional-accrual regression. |
| A-05 | Medium | A failed/uncertain broadcast could encourage duplicate submission. Journal signature before sending; poll chain status; lock new submissions until reconciliation. Compare a copied original transaction message and verify all signatures before broadcast. | Code review, exact browser builders executed on local validator; actual wallet-extension signature UX still needs a funded wallet. |
| A-06 | Medium | The network guard initially used a truncated genesis identifier. Corrected to the full canonical devnet genesis hash in clients, server templates and deployment tooling. | Compared against the official faucet client and public RPC. Local harness intentionally substitutes only this network check. |
| A-07 | Low | Framework/SDK migration left unnecessary server packages and build tooling. Removed obsolete hosting files and unused root Meteora SDK dependency; applied compatible npm advisory fixes. | Next production build, typecheck, dependency scan. |

## Remaining findings / launch blockers

| ID | Severity | Finding | Required resolution |
|---|---|---|---|
| R-01 | Critical trust assumption | A single immutable NAV authority can publish an arbitrary price, enabling bad borrowing or unfair liquidation. Freshness/confidence constraints do not prove price correctness. | Independent manipulation-resistant NAV design, source validation, liquidity haircuts and failure-mode testing. Devnet uses an explicitly artificial fixed 1 test-USDC NAV. |
| R-02 | High | No continuously operated liquidation keeper, market caps, utilization rate curve, emergency pause, insurance or calibrated liquidity limits. Thin memecoin liquidity can leave bad debt; suppliers absorb loss. | Implement and stress-test risk limits, liquidation operation and governance before mainnet. UI transaction flags do not pause already-deployed contracts. |
| R-03 | High | Upgrade authority is a local development key; the operator is a separate devnet-only key. This is not production governance. | Hardware-backed multisig/timelock, protected custody, reproducible deployed-byte verification and documented upgrade procedures. Never put upgrade keys in Vercel. |
| R-04 | High dependency advisory | `bigint-buffer` has a native `toBigIntLE` buffer-overflow advisory, inherited through SPL Token. No compatible upstream fix was offered by npm. | Remove/replace/audit the affected path or use a reviewed fixed dependency before mainnet. No blind `npm audit fix --force` downgrade. |
| R-05 | Moderate dependency advisories | Remaining Web3/Jayson transitive `stream-json` and `uuid` advisories. No inbound JSON streaming server or UUID buffer APIs are directly exposed by Ajey, but transitive exposure needs review. | Upgrade to a compatible fixed SDK or document independently verified reachability and mitigation. |
| R-06 | Medium | Rate limits are per-process, not durable/distributed. Public RPC proxy and devnet signing templates can be abused for resource consumption. | Vercel Firewall/provider quotas or a shared limiter before public high-volume operation. Server faucet signatures mint only worthless registered devnet test tokens; users pay their own devnet fees. |
| R-07 | Medium | Constituent mint authorities, liquidity, mutable metadata and nested exposure need admission checks beyond rejecting freezes. Permissionless market symbols are not asset identity. | Approved mint/market registry, mint-authority analysis, circular-exposure rules and liquidity stress tests. |
| R-08 | Product limitation | Dynamic selection and 1,040-token composition operate on sample data. On-chain baskets are immutable, maximum eight direct components. | Reviewed version migration/rebalancing coordinator, real observations, address lookup tables, staged transactions and thousand-token settlement tests. No live auto-rebalancing claim is made. |

## Invariants checked

- Program-owned PDAs control canonical reserve ATAs; user signatures, mint identity and token authority must match.
- Mint inputs round up and redemptions down; a failed final transfer rolls back all earlier transfers and share issuance/burning.
- Supplies/withdrawals account for cash plus accrued debt; unsolicited reserve donations do not inflate share value.
- Debt shares round conservatively; borrow and collateral removal use fresh NAV and 35% LTV; unhealthy liquidation uses 50% threshold and maximum 5% bonus.
- Repayment and debt-free release remain possible without a live NAV publisher. Loss after exhausted collateral is explicitly borne by suppliers.
- Public RPC destinations are configured on the server; callers cannot supply upstream URLs. Methods are allowlisted, batches rejected, body bounded, upstream time-limited, responses uncached.
- Secrets and deployment keypairs are ignored by Git/Vercel; only public addresses belong in the deployment registry.

## Validation evidence

16 TypeScript unit tests, 9 Rust tests, 20 local-validator contract checks and all 8 browser transaction builders passed. The browser builders exercise real instruction serialization, PDA/account derivation, snapshot decoding, simulation and execution on the local validator. Test wallets are ephemeral and no real funds were used. Production Next build and TypeScript checks passed. See [VALIDATION.md](VALIDATION.md) for final deployment checks.

After compatible dependency updates and removing unused root SDK packages: **9 npm findings: 3 high, 6 moderate, 0 critical**. Counts include dependency ancestors, not nine independent defects. The separate Meteora SDK package has its own lockfile/advisories and is not imported by the hosted application's request handlers.

## Required release decision

Do not enable mainnet by changing a UI switch. Commission independent contract/economic review, resolve high dependency findings, implement production NAV and liquidations, establish upgrade governance and run funded devnet soak/chaos tests first. These are specific unresolved implementation and validation requirements, not evidence that the currently reviewed code is safe for custody.

## Live-market extension — September 26, 2026

The new default terminal uses provider data rather than fixtures. Added checks reject malformed/nonfinite prices, duplicate constituent mints, partial discovery, stale prices and unsafe quote inputs. Index quantities remain fixed between monthly rebalances; reconstitution preserves level continuity. Missing marks stop valuation instead of reallocating the remaining assets. Quote response races are discarded if the selected token or amount changes. External URLs use exact mints and fixed venue hosts.

New limitations: provider metadata and market cap can be manipulated; verification is not an audit. The 15-minute freshness threshold frequently suspends broad-index valuation because some long-tail assets trade infrequently. Reference prices cannot secure lending collateral. Futures and options shown belong to external venues; AJ 500 derivatives are not listed. The index is not backed by funded custody or issued receipts. Scheduled Station processing has read-only repository access and produces artifacts; automatic composition publication is not authorized. See LIVE-MARKETS.md for boundaries and source provenance.
