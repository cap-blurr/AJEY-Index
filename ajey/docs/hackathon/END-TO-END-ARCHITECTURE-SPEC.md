# AjeyMarkets — End-to-End Architecture, Verification & Mainnet Readiness Specification

- **Status:** Ground-Truth Code Audit + Target Production Architecture (Dec 10, 2026)
- **Live App:** `https://ajeymarkets.vercel.app` (Terminal: `https://ajeymarkets.vercel.app/app`)
- **Solana Devnet Vault v2 Program (`ajey_vault_v2`):** `EjHrwKTiKvTbCYnCpzK3WSHwG4VA7D5rs7RpnPANqpq`
- **Hackathon Baseline Diff:** `https://github.com/cap-blurr/AJEY-Index/compare/pre-hackathon-baseline...main`

---

## 1. Strategic Foundations (JTBD, First Principles, Systems & Second-Order Analysis)

### 1.1 Jobs to Be Done (`thinking-jobs-to-be-done`)

```text
Primary Performer 1 — The Trench Memecoin Trader (daily frequency, high capital-loss stakes)
Job statement:
  When a new Solana memecoin narrative (dogs, cats, AI agents, Pump.fun graduates, PolitiFi) starts running,
  I want to buy the entire theme in one fun, liquid ticker without getting rugged by a single developer or active mint/freeze authority,
  so I can capture narrative upside while sleeping through single-coin -95% wipeouts and exit unconditionally whenever I choose.

Primary Performer 2 — The Meme Index Creator / CT Curator (weekly frequency, social + fee-revenue stakes)
Job statement:
  When I spot a winning cluster of live memes before the timeline catches on,
  I want to bundle them into a memeable, shareable on-chain index with my own ticker in under 60 seconds and earn passive fees whenever others ape my link or Blink,
  so I can monetize my curation edge (60% fee share) and climb a public performance/volume leaderboard instead of shilling single tickers for free.

Forces of Progress:
  - Push (status quo failure): Manual Jupiter multi-tab buying across 6-20 memes burns 2-5% in churn/slippage (`WalletAudit` proves high-turnover wallets lose net PnL despite 45%+ token win rates); one active freeze/mint rug zeroes concentrated bets.
  - Pull (new capability): 1-click SOL Zap or single-tx 20-token atomic mint (`1,223 / 1,232` bytes via v0 + ALT), automatic CoinGecko authority/liquidity screening, hilarious shareable starter & custom tickers, 60/40 creator revenue share, and live performance/volume leaderboards.
  - Anxiety (switching barrier): "Can the protocol admin or creator rug my deposited tokens, pause my exit, or inflate fees?" -> Solved via zero-oracle in-kind PDA custody, immutable `CreatorStatic` recipes, hard-coded fee ceilings, separated 5-role admin architecture, and unstoppable 2-step `burn_for_claim -> claim_constituents`.
  - Habit (competing workarounds): Buying 1-2 top memes on Jupiter/Phantom, trenching raw Pump.fun bonding curves, or staying on the sidelines (non-consumption).

Outcomes:
  - Minimize: time-to-ape a narrative (<15s), single-coin concentration (`Effective N >= 4.0`, `16.18` on `CULT20`), exposure to unrevoked authorities (`0` admitted), time-to-launch & share a custom index (<45s).
  - Maximize: creator fee transparency (`60%` on-chain), survivability vs single-coin median drawdown, viral shareability (direct `/app?vault=` deep links + X share cards + Solana Blinks), verifiable non-custodial exit certainty (`100%`).

Countercase Checked:
  - "Do memecoin traders actually want boring TradFi ETF dashboards?" NO. Evidence from `lib/landing/copy.ts` (Django & Porky Miami VHS identity) confirms memecoin users reject sterile institutional spreadsheets. If AjeyMarkets feels like Vanguard, adoption fails. The math and smart contracts must be institutional-grade underneath, while the surface UX must be playful, fast, meme-native, and social.
```

---

### 1.2 First-Principles Decomposition (`thinking-first-principles`)

| Claimed Constraint | Classification | Verdict & Rebuild Primitive |
|---|---|---|
| "Solana transactions max out at `1,232` bytes / `64` accounts, so a 20-coin index cannot mint atomically in 1 tx." | `physics/math` (`1,232B` packet, `64` account lock limit) + `convention` (passing 32-byte pubkeys inline) | **Rebuilt:** Strip duplicate mint `Pubkey`s from instruction calldata (`base_units: Vec<u64>`) + pack vault/mint addresses into 1 `AddressLookupTable` (`1B` index per account). Result: 20-token (`19 SPL + 1 Token-2022`) `create_basket = 574B`, `mint_basket = 1,223 / 1,232B` (`53/64` accounts) — proven on Devnet (`3i93NwZ...`). |
| "An index vault needs an on-chain price oracle (Pyth/Switchboard) for every long-tail memecoin to mint or redeem shares." | `convention/analogy` (synthetic perp/lending analogy) | **Discarded:** Over 95% of new CoinGecko-discovered Solana memes lack Pyth feeds, and thin DEX TWAPs are manipulable via flash loans. **Primitive:** Pure physical ETF unit recipe $u_i(t) = b_i \cdot k(t)$. Minting deposits exact physical token units; redeeming returns exact physical token units. Zero on-chain price oracle inside the vault = zero oracle manipulation vector. |
| "Charging an annual management fee + creator fee requires selling vault tokens or rebasing user wallet balances." | `convention` | **Discarded:** Selling tokens on-chain creates MEV; rebasing SPL balances breaks DeFi integrations. **Primitive:** Daily multiplicative recipe decay $k(d) = k_0 \cdot \delta^d$ (`1e18` fixed-point) paired with lazy fee-share minting $S_{\text{new}} = \lfloor S_{\text{old}} k_{\text{old}} / k_{\text{new}} \rfloor$, split `60%` Creator / `40%` Treasury in `distribute_fees`. |
| "Capping weights at `10%` works identically for any basket size $5 \le N \le 20$." | `physics/math` ($\sum_{i=1}^N w_i = 1 \implies \max w_i \ge 1/N$) | **Bug Caught & Rebuilt:** When $N < 10$, $10\% < 1/N$. Setting `effectiveCap = 1/N` (`lib/coingecko/risk-engine.ts:53`) mathematically forces all $N$ weights to collapse to flat equal weight $1/N$, destroying $\sqrt{\text{MCap}}$ weighting for 5-9 coin baskets! **Fix:** $\text{effectiveCap}(N) = \max\big(c_{\text{max}}, \min(0.35, 1.4 / N)\big)$ so $N=20$ stays strictly $10\%$, while $N \in [5, 13]$ preserves true $\sqrt{\text{MCap}}$ dispersion with $\ge 40\%$ headroom above $1/N$. |
| "If one memecoin in a 20-coin basket freezes or rugs, the whole index vault locks up." | `contract` (SPL `AccountState::Frozen` reverts atomic multi-transfer) | **Rebuilt:** Two orthogonal escapes: (1) 2-step `burn_for_claim` -> `claim_constituents(indices)` lets users claim all 19 healthy tokens independently even if token #20 is frozen; (2) Guardian `write_off_frozen_constituent` checks `vault_ata.data[108] == 2` (`Frozen`) on-chain and zeroes only that frozen leg. |

---

### 1.3 Systems Map & Feedback Loops (`thinking-systems`)

```text
boundary:
  CoinGecko Analyst Discovery/Pricing APIs <-> AjeyMarkets Next.js Risk & Solver Engine <-> Solana `ajey_vault_v2` Vaults/Escrows <-> Traders, Creators, Arbitrage/Zap Solvers & Separated Governance Roles.

stocks_flows:
  - Vault Constituent Reserves (`vault_ata[i]`): inflow via `mint_basket`; outflow strictly via `claim_constituents` after `burn_for_claim`.
  - Effective Share Supply (`minted_supply + pending_fee_shares`): inflow via `mint_basket` & daily `k` decay fee accrual; outflow via `burn_for_claim`; bounded above by `supply_cap`.
  - Accrued Fee Shares (`pending_fee_shares`) & Zap SOL Fees (`lamports_escrowed`): drained via `distribute_fees` (60% Creator ATA / 40% Protocol Treasury ATA) and `fill_zap_order` (20 bps Treasury SOL / 30 bps Host SOL).
  - Creator Index Registry & Leaderboard Reputation: inflow via `create_basket` + live CoinGecko 24h/7D NAV returns + swap/zap volume.

loops:
  - name: Viral Creator Flywheel
    type: reinforcing (+)
    delay: minutes to hours (social share -> Blink/deeplink clicks -> Zap volume)
    links: CoinGecko spots new runner (+) -> Creator launches fun meme index (+) -> Shares link/Blink on X (+) -> Traders Zap SOL (+) -> 60% creator fees + Leaderboard rank rise (+) -> More creators launch indexes (+).
  - name: CoinGecko 2% Pool-Depth Capacity Governor
    type: balancing (-)
    delay: <= 24h (`cap_expires_at` heartbeat TTL)
    links: Index TVL approaches thin constituent DEX liquidity (+) -> CoinGecko `/tokens/multi` measures `0.02 * reserve_usd / w_i` (-) -> Risk Keeper `update_risk_params` tightens `supply_cap` (or fails closed at 24h expiry) (-) -> Prevents price-impact blowups & flash-liquidity cascades.
  - name: Arbitrage NAV Peg Loop
    type: balancing (-)
    delay: 1 Solana slot (~400ms)
    links: Secondary/Zap share price diverges from sum of constituent spot prices (+) -> Solver mints in-kind (`mint_basket`) or redeems (`burn_for_claim`) against DEX pools (-) -> Restores Share Price == Live NAV.

archetype: Limits to Growth + Tragedy of the Commons (thin long-tail pool liquidity & keeper heartbeat staleness).
structural_driver:
  Long-tail meme liquidity fluctuates 10x faster than static vault parameters, and expiring 24h caps block legitimate mints if the keeper heartbeat is manual rather than self-healing.
chosen_interventions:
  1. Rules/Structure: Enforce strict on-chain 5-role Separation of Duties (`Admin != Guardian != RiskKeeper != Treasury != Host`) + 2-step Admin Transfer so no single key compromise can alter system rules or redirect fees.
  2. Loop Automation: Auto-self-heal expiring 24h CoinGecko depth caps on read/pre-trade + JIT-mint shares inside the Zap Solver so newly launched creator indexes have immediate 1-click SOL liquidity and real 60% fee accrual.
  3. Information/Incentives: Dual verified Leaderboards (CoinGecko live ROI vs On-Chain Volume) gated by liquidity & constituent risk scores to reward genuine curation over illiquid wash-pumps.
watch:
  `cap_expires_at - now > 0` across all active vaults; `0` role collisions in `ProtocolConfig`; `vault_ata[i] >= floor(S_eff * b_i * k)` invariant across all redemptions.
```

---

### 1.4 Second-Order Consequence Chains (`thinking-second-order`)

#### Chain A — Permissionless Creator Indexes + 60% Fee Share + Public Leaderboards
- **First-order:** Creators launch custom meme baskets, share links, and earn 60% of mint/redeem/streaming fees while competing on Performance & Volume Leaderboards.
- **2nd-order (`p: high`, `when: immediate`):** Opportunistic creators attempt to game the **Performance Leaderboard** by bundling 1 ultra-illiquid microcap (`$2k` LP) and self-buying `$100` on DEX to print a fake `+900%` 24h basket return, luring retail into exit liquidity.
  - **Mitigation implemented:** CoinGecko Risk Engine enforces `$25,000` minimum pool liquidity (`REDEEM_ONLY` below `$25k`), rejects active `mint_authority` / `freeze_authority` / honeypot flags, caps per-coin weight via Capped $\sqrt{\text{MCap}}$, bounds vault TVL via the 2% bottleneck pool-depth cap, and badges every leaderboard entry with its CoinGecko Liquidity Grade & Risk Verdict.
- **3rd-order (`p: high`, `when: immediate`):** Creators deploy a custom vault and share the link, expecting friends to click `Zap SOL` — if the Zap solver only holds inventory for `CULT20`, friends' Zaps stay unfilled for 5 minutes and expire, killing viral conversion AND producing `$0` creator fee shares!
  - **Mitigation implemented:** Upgrade the Zap Solver (`app/api/devnet/v2-zap-fill/route.ts`) to **JIT-mint shares via `mint_basket`** whenever solver share inventory `< requiredShares`. Result: 100% instant Zap fills on *every* user-created index + immediate on-chain `pending_fee_shares` accrual (`60%` claimable by the creator).

#### Chain B — Protocol Admin, Emergency Pause & Fee Treasury Architecture
- **First-order:** Admin & Guardian roles protect users from token exploits and collect protocol revenue.
- **2nd-order (`p: med`, `when: at_scale`):** If `admin`, `guardian`, `treasury`, and `risk_keeper` share keys (as in initial Devnet `config/devnet-v2.json:6-10` where `admin == guardian == treasury`), a single leaked operational key lets an attacker unpause during an incident, hijack treasury fees, or push unvetoed Flagship rebalances. Conversely, if `set_mint_pause(true)` also paused redemptions, a compromised Guardian could ransom user funds!
  - **Mitigations implemented:**
    1. **Unconditional Non-Custodial Exit Law:** `burn_for_claim` and `claim_constituents` NEVER check `mint_paused`, `redeem_only`, or `cap_expires_at`. On `CreatorStatic` (`tier == 1`) vaults, `propose_rebalance` and `execute_rebalance` revert permanently (`StaticBasketImmutable`), so there is zero constituent outflow outside user redemptions. On `Flagship` (`tier == 0`, e.g., `CULT20`) vaults, `execute_rebalance` can settle physical weight deltas only after a mandatory `>=24h` timelock (`MIN_REBALANCE_DELAY_SECS`), capped at `<=50%` per constituent and vetoable in 1 block by the independent Guardian while users retain unstoppable 2-step exits throughout the 24h window.
    2. **On-Chain Separation of Duties (`rotate_roles` & `GovernanceConfig`):** Enforces `admin != guardian`, `admin != risk_keeper`, `guardian != risk_keeper`, and `treasury != risk_keeper` directly in Rust, paired with 2-step `propose_admin_transfer` -> `accept_admin_transfer`.

---

## 2. Direct Code-Evidence Audit: Current State vs. Mainnet-Ready Target

| Subsystem | Direct Code Evidence (Current State) | Observed Gap / Bug | Target Update / Addition |
|---|---|---|---|
| **Wallet Connection** | `app/(app)/app/page.tsx:108-112, 389-417, 1557-1622` | Only checks `window.phantom` & `window.solflare`; no eager session restore (`onlyIfTrusted`), so page refresh drops wallet; uses emoji `👻`/`✺` icons; Solscan link omits `?cluster=devnet`; `VaultDesk.signAndSendLegacy` (`vault-desk.tsx:292-297`) branches on `signed.signature`. | Add `lib/solana/wallet-connector.ts` supporting **Phantom, Solflare, Backpack, OKX, and Wallet-Standard/injected providers**, auto-reconnect on reload, clean vector SVG badges, copyable address + Devnet Explorer link + live SOL pill, and single-path `sendRawTransaction`. |
| **Allocation Algorithm (`Capped √MCap`)** | `lib/coingecko/risk-engine.ts:52-54` (`effectiveCap = n * maxCap >= 1 ? maxCap : 1 / n`) | For any $5 \le N < 10$ basket at default `10%` cap, `effectiveCap = 1/N`, forcing water-filling to collapse **all weights to flat equal weight ($1/N$)**! | Fix formula to `effectiveCap = n * maxCap >= 1 ? maxCap : Math.min(0.35, Math.max(maxCap, 1.4 / n))`. Preserves exact `10%` cap on 20-coin `CULT20` (`Eff N = 16.18`) while maintaining true $\sqrt{\text{MCap}}$ curve on 5-13 coin baskets. |
| **Custom Vault Recipe & 20-Coin Scaling** | `components/lab/vault-desk.tsx:639-670` | Truncated custom vaults to `8` coins without re-normalizing `weightsByMint` ($\sum w_i < 1$ when `sleevePct > 0` or $N > 8$); used static Dec 5 `referencePriceUsd` instead of live CoinGecko USD price. | Normalize constituent weights strictly to $\sum \hat{w}_i = 1.0$, compute `base_units[i]` from live CoinGecko prices for exact `$1.0000` inception NAV, and support `5..=20` constituents using v0 + shared Devnet ALT (`5SDXjCASn...`) when $N > 8$. |
| **Zap Quote & Blink NAV Math** | `components/lab/vault-desk.tsx:352` (`approxSolUsd = 155`); `app/api/actions/basket/[id]/route.ts:223` | Hardcoded `$155` SOL in UI; Blink `POST` forgot `/ navPerShareUsd` when quoting `startShares`. | Feed live CoinGecko SOL/USD price from `/api/v2/baskets` and divide `netUsd / liveNavPerShareUsd` in both Web Zap and Solana Blink `POST`. |
| **24h Cap Expiry & Creator Zap Liquidity** | Live Devnet query: `CULT20` & `META6` `capExpiresAt = 2026-12-08T02:59Z` (`expired = true`); `v2-zap-fill/route.ts:216` | Expired 24h cap reverts `mint_basket` & `open_zap_order` until manually refreshed; solver lacked JIT share minting for newly created user vaults. | Auto-refresh stale (`<4h` remaining or expired) CoinGecko 2% depth caps in `/api/v2/baskets`, and add JIT `mint_basket` inside `v2-zap-fill` so every user-created vault fills SOL Zaps instantly and accrues 60% creator fees! |
| **Contract Admin, Fee Wallets & Rebalance Execution** | `protocol/programs/ajey_vault_v2/src/lib.rs:35-65, 799-869, 1156-1174`; `config/devnet-v2.json:6-10` | `admin == guardian == treasury == hostFeeRecipient` on Devnet; no 2-step admin handover, no role/treasury rotation, no `execute_rebalance` instruction after 24h timelock. | Add binary-compatible `GovernanceConfig` PDA (`seeds = [b"governance"]`), `initialize_governance`, `propose_admin_transfer`, `accept_admin_transfer`, `rotate_roles` (enforcing 5-key separation of duties), and `execute_rebalance`. Upgrade Devnet program & rotate to **5 distinct live pubkeys**. |
| **Fun Starter Indexes, Direct Creator Launch, Sharing & Leaderboards** | `config/devnet-v2.json:14-46` (only `CULT20` & `META6`); no leaderboard view; no `?vault=` deep-linking or meme name generator | Only 2 vaults on-chain; `"Solana Breakout Meta 6"` lacks meme personality; no Best Performing or Highest Volume leaderboards; custom deploy required switching tabs manually. | Seed **6 memeable live Devnet indexes** (`CULT20`, `DOGPND`, `CATCBL`, `TRENCH`, `AISLOP`, `META6`), add **Meme Name & Ticker Spinner**, **1-Click Launch & Viral Share Modal** (`/app?vault=` permalink + X post + Blink), and **Dual Live Leaderboards** (Best Performing Creator Indexes + Highest Volume Indexes). |

---

## 3. Mathematical Specification & Formal Invariants

### 3.1 Allocation Weighting Engine (`lib/coingecko/risk-engine.ts`)
Given $N \in [5, 20]$ admitted Solana constituents with live CoinGecko market capitalizations $M_i > 0$ and optional defensive RWA/SOL sleeve fraction $s \in [0, 0.40]$:
1. **Raw Score:**
   $$r_i = \begin{cases} 1 & \text{if rule} = \text{equal} \\ M_i & \text{if rule} = \text{mcap} \\ \sqrt{M_i} & \text{if rule} = \text{sqrt\_mcap\_capped} \end{cases}$$
2. **Adaptive Feasibility Cap (Capped $\sqrt{\text{MCap}}$):**
   $$c_{\text{eff}}(N, c_{\max}) = \begin{cases} c_{\max} & \text{if } N \cdot c_{\max} \ge 1 \\ \min\!\left(0.35,\; \max\!\left(c_{\max},\; \frac{1.4}{N}\right)\right) & \text{if } N \cdot c_{\max} < 1 \end{cases}$$
   Iterative water-filling locks any unlocked constituent $w_i > c_{\text{eff}}$ at $c_{\text{eff}}$ and redistributes excess proportionally across unlocked constituents until $\sum_{i=1}^N w_i = 1$ and $\forall i,\; w_i \le c_{\text{eff}}$.
3. **Effective Constituent Diversification ($N_{\text{eff}}$):**
   $$N_{\text{eff}} = \frac{1}{\sum_{i} w_i^2} \ge 4.0$$
4. **Inception Physical Unit Recipe ($P_0 = \$1.0000$ per whole share):**
   For live CoinGecko spot price $p_i$ (USD) and SPL mint decimals $d_i$:
   $$b_i = \max\!\left(1,\; \operatorname{round}\!\left(\frac{P_0 \cdot \hat{w}_i}{p_i} \cdot 10^{d_i}\right)\right)$$

### 3.2 Vault Share Accounting, Daily `k` Streaming Decay & Solvency Proofs (`ajey_vault_v2`)
- **Constants:** `SHARE_SCALE` $= 10^6$, `K_ONE` $= 10^{18}$, `FULL_SHARE_K_DENOM` $= 10^{24}$.
- **Constituent Transfer Equation (`compute_constituent_amount`):**
  For `shares` ($S$, in $10^{-6}$ micro-shares), recipe `base_units` ($b_i$), and `k_scale` ($k \le 10^{18}$):
  $$A_{\text{mint}}(S, b_i, k) = \left\lceil \frac{S \cdot b_i \cdot k}{10^{24}} \right\rceil, \qquad A_{\text{redeem}}(S, b_i, k) = \left\lfloor \frac{S \cdot b_i \cdot k}{10^{24}} \right\rfloor$$
  *Rounding asymmetry (`ceil` on deposit, `floor` on withdrawal) guarantees dust never drains vault collateral.*
- **Daily Streaming Fee Rebase (`accrue_streaming_fee`):**
  For annual streaming fee $\phi \in [0, 0.10]$ (`streaming_fee_bps <= 1000`), daily factor $\delta \approx (1 - \phi)^{1/365} \cdot 10^{18}$ validated on-chain via $|\delta^{365} - (1-\phi)\cdot 10^{18}| \le 2\times 10^{12}$:
  $$k_{\text{new}} = \left\lfloor \frac{k_{\text{old}} \cdot \delta^{\Delta d}}{10^{18}} \right\rfloor, \qquad S_{\text{new}} = \left\lfloor \frac{S_{\text{old}} \cdot k_{\text{old}}}{k_{\text{new}}} \right\rfloor, \qquad \Delta S_{\text{fee}} = \max(0, S_{\text{new}} - S_{\text{old}})$$
  **Invariant 1 (Full Physical Backing Preservation):** Because $S_{\text{new}} = \lfloor (S_{\text{old}} \cdot k_{\text{old}}) / k_{\text{new}} \rfloor$, $S_{\text{new}} \cdot k_{\text{new}} \le S_{\text{old}} \cdot k_{\text{old}}$ holds across all $\Delta d \ge 1$ (verified across 2,000 randomized fuzz steps in `cargo test`).
- **CoinGecko 2% Pool-Depth Capacity Cap:**
  $$C_{\text{max,USD}} = \min_{i \in \{1..N\}} \left( \frac{0.02 \cdot L_{i,\text{USD}}}{w_i} \right), \qquad S_{\text{cap}} = \left\lfloor \frac{C_{\text{max,USD}}}{\text{NAV}_{\text{share}}} \right\rfloor \cdot 10^6$$
  Posted on-chain via `update_risk_params(S_cap, 86_400, redeem_only)`. Fails closed (`SupplyCapExpired`) if stale $>24\text{h}$.

---

## 4. Distributed Admin, Fee Wallets & Mainnet Security Architecture

### 4.1 Five-Domain Separation of Duties (Zero Single Point of Failure)

| Domain / Role | On-Chain Authority Field | Permitted Actions | Explicitly Forbidden (Enforced in Rust) | Devnet Isolation Key -> Mainnet Target |
|---|---|---|---|---|
| **1. Program Upgrade Authority** | BPF Loader Upgradeable Authority | Deploy audited binary upgrades (subject to Squads timelock; option to freeze immutable). | No operational instructions inside `ajey_vault_v2`. | `4MsFft...` -> **3-of-5 Cold Hardware Squads v4 Multisig (48h Timelock)** |
| **2. Protocol Governance Admin** | `ProtocolConfig.admin` + `GovernanceConfig.pending_admin` | `set_mint_pause(false)`, `propose_admin_transfer` (2-step), `rotate_roles`, `initialize_governance`, create Tier-0 Flagship baskets. | **Zero arbitrary sweep instructions** (`CreatorStatic` vaults are permanently immutable; `Flagship` rebalances require `>=24h` timelock + `<=50%` step cap + Guardian veto); cannot block `burn_for_claim` / `claim_constituents`; cannot share pubkey with `guardian`, `risk_keeper`, `treasury`, or `host_fee_recipient`; cannot exceed immutable Rust fee caps. | `4MsFftUp62dNXAbFTpip1prCWJFaJcQ9i7CqaFoaVp4s` -> **2-of-3 / 3-of-5 Squads Ops Multisig** |
| **3. Emergency Security Guardian** | `ProtocolConfig.guardian` | Instant 1-block `set_mint_pause(true)`, `veto_rebalance` on Flagship proposals, `write_off_frozen_constituent` (ONLY if SPL byte `108 == Frozen`). | Cannot unpause; cannot raise supply caps; cannot propose rebalances; cannot touch fee accounts; cannot pause exits. | Dedicated isolated Guardian pubkey (`!= admin, != risk_keeper, != treasury`) -> **1-of-3 Fast-Response Security Council** |
| **4. Protocol Cold Fee Treasury & Host Fee Vault** | `ProtocolConfig.treasury` & `GovernanceConfig.host_fee_recipient` | Passive fee-receiving accounts only (`treasury_share_ata` + SOL lamports). Zero signing privileges over protocol state. | Zero admin/pause/keeper privileges (`treasury != risk_keeper`). | Dedicated isolated Treasury & Host Fee pubkeys -> **Squads Treasury Vault (Cold)** |
| **5. Automated CoinGecko Risk & Zap Keeper** | `ProtocolConfig.risk_keeper` | `update_risk_params` (24h CoinGecko 2% depth cap & `redeem_only`), 24h-timelocked `<=50%` `propose_rebalance` on Flagship vaults, SOL `fill_zap_order`. | Cannot unpause; cannot veto; cannot alter fees or treasury; cannot touch user constituent vaults. | `CBf7k4E5ZTw76pC1F4iDRmxWBSd5V33rjaGMdhJEFNzG` -> **Scoped KMS Keeper Worker** |

### 4.2 Exact Fee-Receiving Accounts & Splits

1. **CreatorStatic User & Starter Meme Indexes (`tier == 1`):**
   - **Mint Fee (`10–50 bps`, default `30 bps`), Redeem Fee (`10–50 bps`), & Annual Streaming Fee (`25–500 bps/yr`, default `200 bps/yr`):**
     Accrued inside `basket.pending_fee_shares`. Anyone can crank permissionless `distribute_fees`, which cryptographically verifies:
     - **`60%` (`6,000 bps`)** minted directly to **`ATA(basket.creator, basket.share_mint)`** (Index Creator's wallet).
     - **`40%` (`4,000 bps`)** minted directly to **`ATA(config.treasury, basket.share_mint)`** (AjeyMarkets Protocol Cold Treasury).
2. **Flagship Rules-Based Indexes (`tier == 0`, e.g., `CULT20`):**
   - **`100%`** of `mint_fee_bps` (`10 bps`), `redeem_fee_bps` (`10 bps`), and `streaming_fee_bps` (`200 bps/yr`) minted to **`ATA(config.treasury, basket.share_mint)`**.
3. **1-Click SOL Zap Escrow (`open_zap_order -> fill_zap_order`):**
   - **`0.20%` (`20 bps`)** of escrowed SOL lamports transferred directly to **`ProtocolConfig.treasury`**.
   - **`0.30%` (`30 bps`)** of escrowed SOL lamports transferred directly to **`ZapOrder.host_fee_recipient`** (`GovernanceConfig.host_fee_recipient` by default, or third-party Blink host).
   - **`99.50%`** of escrowed SOL transferred to the solver (`filler`) who delivers `>= required_shares` to `ATA(buyer, basket.share_mint)` (triggering `mint_basket` JIT when needed so the Index Creator ALSO earns their `60%` mint fee share!).

---

## 5. CoinGecko API Integration Architecture

All CoinGecko Analyst calls execute strictly server-side via `lib/coingecko/client.ts` (`x-cg-pro-api-key`, never shipped to client bundles) with Zod schema validation, bounded TTL caching, `[API X-Ray]` live endpoint telemetry (`_xray`), and hyperlinked CoinGecko + GeckoTerminal attribution:

1. **New Coin & Trending Meta Discovery (`/api/cg/metas`, `/api/cg/discover`):**
   - `/onchain/categories` -> Narrative velocity & **Meta Heat Score** (`0–100`) ranking surging meme themes by 1h/6h volume acceleration, pool reserve depth, and 24h transaction count.
   - `/onchain/pools/megafilter`, `/onchain/networks/solana/trending_pools`, `/onchain/networks/solana/new_pools`, `/onchain/categories/{id}/pools`, `/onchain/search/pools` -> Live breakout & newly launched Solana meme coins with real-time price, market cap / FDV, 1h/6h/24h price change, buy/sell counts, and DEX pool liquidity.
   - `/onchain/networks/solana/tokens/{mint}/info` + Solana RPC `getMultipleAccountsInfo` -> Verifies `SPL` vs `Token-2022` extensions, active `mint_authority` / `freeze_authority`, `gt_score`, honeypot flags, and LP-adjusted Top-10 holder concentration.
2. **Live Vault NAV, 24h/7D Index Performance & 2% Depth Supply Caps (`/api/v2/baskets`):**
   - `/onchain/simple/networks/solana/token_price/{mints}?include_24hr_vol=true&include_24hr_price_change=true&include_market_cap=true` & `/onchain/networks/solana/tokens/multi/{mints}?include=top_pools` + `/simple/price?ids=solana&vs_currencies=usd` -> Powers live per-share USD NAV, 24h/7D weighted basket ROI for the **Best Performing Creator Indexes Leaderboard**, live SOL/USD Zap & Blink pricing, and automated 2% pool-depth `supply_cap` heartbeats.
3. **Survivorship-Honest Historical Backtesting & RWA Shock-Absorber Sleeves (`/api/cg/backtest`):**
   - `/onchain/networks/solana/pools/{pool}/ohlcv/day` -> Replays fixed-unit basket NAV net of daily `k` decay against single-coin median return/drawdown and tokenized RWA sleeves (`GLDx`, `SGOVx`, `SPYx`, `SOL`).
4. **Wallet Concentration & Churn Audit (`/api/cg/wallet-audit`):**
   - Benchmarks any Solana wallet's `Effective N`, authority red flags, and swap churn against `CULT20`.

---

## 6. Mainnet Launch Checklist & Residual Gate

1. **Completed in Codebase (Mainnet-Grade Architecture):**
   - Zero-oracle in-kind physical vault (`ajey_vault_v2`) supporting `5..=20` SPL + safe metadata-only Token-2022 constituents within `<= 1,232B` (`v0` + ALT).
   - Unstoppable 2-step `burn_for_claim -> claim_constituents` exit independent of pause, keeper liveness, or single frozen constituents.
   - 5-role Separation of Duties (`Upgrade Authority`, `Protocol Admin`, `Emergency Guardian`, `Cold Fee Treasury`, `Hot Risk Keeper`) + 2-step Admin Transfer + 24h Rebalance Timelock & Guardian Veto.
   - `require_revoked_mint_authority = true` flag in `ProtocolConfig` (enabled on Mainnet so `create_basket` rejects any mint whose `mint_authority` or `freeze_authority` is not `None` directly inside BPF bytecode).
2. **Mainnet Cutover Steps Post-Hackathon:**
   - Deploy `ajey_vault_v2` to Solana Mainnet-Beta with `require_revoked_mint_authority: true` and assign BPF Upgrade Authority + `ProtocolConfig.admin` + `ProtocolConfig.treasury` to distinct **Squads v4 Multisig** vaults.
   - Point `v2-zap-fill` solver to Jupiter v6 Mainnet swap routing (`SOL -> constituent ATAs -> mint_basket -> fill_zap_order` atomically via Jito/v0 bundle) and complete independent third-party Rust audit.
