# Deployment and operations

## Web application

Repository: `porkytheblack/ajey`, application root `ajey`. Vercel project `ajey` in `porkytheblacks-projects` uses Next.js, Node 22, `npm ci`, and `npm run build`. The GitHub integration is configured to use root directory `ajey`.

Run locally:

```sh
cd ajey
npm ci
npm run dev
```

Configuration is described in `.env.example`. Public API endpoints:

- `/api/health`: app version, network, registry deployment status and commit.
- `/api/protocol`: public verified deployment registry and transaction availability.
- `/api/pools?page=1`: validated live Meteora pool discovery.
- `/api/rpc`: same-origin allowlisted Solana RPC proxy; no configurable caller URL.
- `/api/devnet/prepare`: fixed faucet/NAV templates, partially signed by the dedicated devnet operator. The user's wallet is the fee payer and must approve the transaction. No arbitrary client transaction is accepted for server signing.

`AJEY_TRANSACTIONS_ENABLED=true` has no effect until the registry status is `deployed` and all required accounts exist. Clients verify the actual full devnet genesis hash. No mainnet execution mode is shipped.

## Contract deployment

Local development keys live in ignored `protocol/.keys/` with mode 600. They are not backed up in Git or Vercel. Safeguard them separately. The current deployer public address is `FkdBws8CXUvsq5keHCu7KyooQsxcjcijyehaCqtXxiwt`; program address is `8mjyXdPBveBo8rPXZfU7f1gSynXbt94njsthoFHtSGZF`.

The deployer requires **free devnet SOL**, never real SOL. With funding available:

```sh
node scripts/deploy-devnet.mjs
```

This command refuses a non-devnet RPC, checks the registry/program key, compiles SBF, checks the devnet rent budget, deploys using a persistent buffer key, verifies the executable account and bootstraps the market. Failed bootstrap can be resumed with `node scripts/bootstrap-devnet.mjs`; known mint keys and PDA existence checks prevent duplicate setup. Validate account contents before resuming a deployment created by different software.

Bootstrap creates tDOG, tCAT and test-USDC mints with a separate devnet operator; an immutable two-component receipt; an isolated 10%-APR market; and 100,000 worthless test-USDC of initial lending liquidity. It writes public addresses to `config/devnet.json` only after successful initialization. NAV is 1 test-USDC per receipt, solely for testing accounting.

After verifying all accounts, add only the **devnet operator** secret JSON to Vercel as `DEVNET_OPERATOR_SECRET` using stdin, set `AJEY_TRANSACTIONS_ENABLED=true`, commit the public registry and redeploy. Never transmit deployer or program private keys to Vercel. Do not print secrets in logs. Updating environment variables requires a new deployment.

## User test flow

1. Connect Phantom or Solflare and use devnet. Obtain free devnet SOL for transaction fees/account rent.
2. Open **On-chain** and claim test tokens. Review/sign the prepared transaction.
3. Mint iAJEY; each whole receipt locks 2 tDOG and 3 tCAT atomically. Redeem to verify backing.
4. Add receipts as collateral. Refresh the test NAV, then borrow within 35% LTV. NAV expires after 60 seconds.
5. Repay with the maximum-payment buffer; release collateral; supply and withdraw test-USDC.
6. Follow every transaction's explorer link. If confirmation is unknown, use **Check status** before repeating. Clearing browser storage removes recovery history, not on-chain assets/debt.

## Local contract checks

```sh
cargo test --locked --manifest-path protocol/Cargo.toml
cargo-build-sbf --manifest-path protocol/programs/ajey/Cargo.toml
solana-test-validator --reset --ledger /tmp/ajey-test-ledger --rpc-port 18999 --faucet-port 18998 --bind-address 127.0.0.1 --bpf-program 8mjyXdPBveBo8rPXZfU7f1gSynXbt94njsthoFHtSGZF protocol/target/deploy/ajey.so
# Separate terminal:
npm run test:protocol
```

Tests use ephemeral wallets. Never reuse a ledger containing user data with `--reset`. The CI workflow runs web lint/typecheck/tests/build and locked Rust tests; validator/SBF/browser checks are currently local release checks.

## Incident handling / operations

- Unknown transaction: preserve its signature and inspect chain history; do not automatically resend a newly signed instruction.
- Stale NAV: borrowing, indebted collateral release and liquidation fail closed. Repayment and collateral addition continue. Devnet users can explicitly refresh the fixed NAV.
- RPC outage: retain known balances as stale; display errors and disallow new actions whose fresh simulation fails. Do not fall back to invented balances.
- Operator outage: disable transaction preparation, rotate to a new test market when necessary; oracle authority is immutable in this version.
- Suspected compromise: stop the hosted transaction UI with the environment flag and redeploy. This **does not freeze on-chain contracts** or stop direct clients. Preserve evidence and follow the governance plan before any program upgrade.
- Monitor app/API availability, RPC errors, operator configuration, NAV age, market cash/debt and liquidation outcomes. Production alerting/keepers are not installed.
- Roll back web deployments through Vercel; an on-chain upgrade needs a separately reviewed binary and explicit key-controlled deployment. Never assume a web rollback reverses transactions.

Public faucets returned rate-limit/empty-faucet errors during this build. Registry status remains the source of truth; do not mark a contract deployed merely because its address was generated.
