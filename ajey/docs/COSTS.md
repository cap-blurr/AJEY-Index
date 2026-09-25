# Ajey deployment costs

Measured 2026-09-25 20:52 UTC using the public **mainnet-beta** RPC's `getMinimumBalanceForRentExemption`. These are quotes, not a mainnet deployment or expenditure. Re-run `node scripts/estimate-deployment.mjs` after changing the program. Exact observations are in [deployment-costs.json](deployment-costs.json).

One custom Anchor program implements both index custody and isolated lending. The already-deployed SPL Token, Associated Token, and Meteora programs do not need to be redeployed.

| Item | Current SOL requirement |
|---|---:|
| Compiled binary | 430,528 bytes |
| Executable program account, 36 bytes | 0.000833120 |
| ProgramData, exact binary capacity | 2.187961080 |
| ProgramData with 20% upgrade headroom | 2.625379560 |
| Temporary upload buffer | 2.187920440 |
| Estimated 479 write transactions, one signature each | 0.002395 base fees |
| Index vault | 0.002707640 |
| Lending market | 0.001884680 |
| Borrower position | 0.001097280 |
| SPL mint | 0.001066800 |
| Associated token account | 0.001488440 |

**Budget approximately 2.7 SOL retained for a program with upgrade room and a small initial market, plus variable transaction fees. Keep about 5 SOL available during deployment for a conservative buffer/rent/retry allowance.** The buffer's lamports are consumed/refunded by the deployment lifecycle; do not count that temporary balance twice as permanent cost. Some deployment paths need less simultaneous capital. Rent rules and RPC quotes can change.

A two-component index plus one market uses a vault, market, two program-created mints and four reserve token accounts: approximately **0.012679680 SOL** in additional account rent, excluding preexisting constituent/quote mints, users, bootstrap ATAs and fees. Every additional user creates their own ATAs/position as needed. A hypothetical 1,024-token hierarchy with eight children per vault requires 147 vaults, 147 receipt mints and 1,170 reserve ATAs, approximately **2.29631748 SOL** in those accounts at these quotes, before lending accounts, users, transactions, or liquidity. This is a capacity estimate, not evidence of a tested 1,024-token deployment.

Rent is not a recurring charge while an account remains rent-exempt. Closing supported accounts may recover it. Ajey does not currently implement vault, market or position closure, so their rent is not user-reclaimable through this program. Closing a deployed program destroys that deployment and must not be treated as a routine savings action.

## Other costs

- **Devnet:** test SOL has no monetary value. Funding availability can still block deployment. Do not buy devnet SOL or send real SOL to solve this.
- **Vercel:** this project uses the existing account/plan. No plan upgrade was purchased. Hosting and bandwidth/function charges follow the account's existing plan; [current pricing](https://vercel.com/pricing).
- **RPC / pricing / keeper:** production needs an authenticated RPC, reliable NAV infrastructure and monitored liquidation workers. Their cost depends on request volume and providers; none has been purchased or quoted here.
- **Independent audit:** this repository's review is internal implementation review, not a commissioned audit. Obtain an actual fixed-scope quote; no invented “audit price” is included.
- **Liquidity:** supplying the lending pool or Meteora pools requires actual capital. This is separate from deployment fees and cannot be inferred from program size.
- **USD conversion:** multiply the SOL budget by a contemporaneous SOL/USD quote. No stale or invented exchange rate is embedded.

References: [Solana program deployment](https://solana.com/docs/programs/deploying), [rent RPC](https://solana.com/docs/rpc/http/getminimumbalanceforrentexemption), [official devnet funding guide](https://solana.com/developers/cookbook/development/airdrops-and-faucets).
