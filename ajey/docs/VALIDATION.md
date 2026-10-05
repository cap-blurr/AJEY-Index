# Validation — 25–26 September 2026

Passed on this checkout:

- **16 TypeScript unit tests**: decimal/u64 bounds, debt rounding, health, basket normalization, overlap/deduplication, >1,000 constituents, cent conservation, dynamic membership, storage validation, and paper lending conservation/limits.
- **9 Rust tests**: checked arithmetic, mint/redemption rounding, stale/future NAV, interest/debt shares, fractional-interest retention and dust liquidation bounds, plus program ID.
- **20 local-validator contract checks**: freeze authority rejection; atomic backing; forged reserves; rollback after an invalid final reserve; redemption; supply shares/minimum; withdrawal minimum; missing/unauthorized/inaccurate NAV; collateralized borrowing; excess LTV; unsafe/unauthorized collateral release; repayment maximum; healthy liquidation rejection; unhealthy liquidation; repayment/release; supplier withdrawal.
- **All 8 exact browser transaction builders executed against the local validator**: mint, redeem, supply, collateral, borrow, repay, release, withdraw. Snapshot decoding and simulation exercised against real account bytes.
- Application lint, TypeScript typecheck and Next.js production webpack build.
- SBF compilation of the reviewed contract; artifact 430,528 bytes. Anchor-generated deprecated `AccountInfo::realloc` warning remains. Validator execution confirms the generated program's runtime compatibility despite cargo-build-sbf's generic syscall warnings.
- Original desktop/mobile paper flows and live Meteora pool discovery checked in-browser before the Next migration; post-deployment verification is recorded separately below when complete.
- Git staging dry run excludes all private keys, `.env.local`, build artifacts and installed dependencies.
- Dependency scan after compatible fixes: 9 root findings (3 high, 6 moderate); see [AUDIT.md](AUDIT.md). No clean dependency audit is claimed.

## Public network status

At preparation time, no public Solana program was deployed. The deployer had zero devnet SOL and public RPC/SolFaucet airdrops failed with rate-limit/empty-faucet errors. The proof-of-work faucet also requires an initial fee balance. `config/devnet.json` is authoritative and remains `awaiting-deployment` until successful deployment/bootstrap; on-chain UI must remain disabled accordingly.

Wallet-extension signing/broadcast on public devnet, long-running liquidation behavior, external NAV, 1,000-token on-chain settlement, mainnet liquidity/execution and independent security review are not validated by these tests. A browser-builder test with an ephemeral local signer does not substitute for testing the user's actual wallet extension.

Reviewed local SBF SHA-256: `ada357741f6dd7cb7019660d06477b1e671d313a157942fb79f60dfd5df9ef7b`.

## Hosted release checks

Current production: https://ajeymarkets.vercel.app (Vercel project `ajeymarkets`, deployed from `main` since 2026-10-05; the full landing and terminal browser suite, 152 checks, passed against it).

Initial production deployment, since superseded: https://ajey-eight.vercel.app (Vercel deployment `dpl_FH2BU6yaX47GS11q1vTpWpyJyLtt`, initial commit `943588f`). The actual hosted homepage renders and navigation works. Local Next checks additionally verified rejected cross-origin requests (403), disallowed RPC methods/batches/null bodies (400), disabled devnet preparation (503), false mainnet/transaction flags and the correct devnet genesis through the proxy. The migrated On-chain screen fits a 390px mobile viewport with no horizontal overflow.
