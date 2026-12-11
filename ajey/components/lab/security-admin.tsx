"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  Check,
  ExternalLink,
  KeyRound,
  Lock,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Unlock,
  X,
} from "lucide-react";
import { PublicKey } from "@solana/web3.js";
import { HostBubble } from "@/components/app/hosts";
import { Chrome, Neon } from "@/components/landing/ui";
import {
  makeBrowserRpcConnection,
  signSendAndConfirmHttp,
  type SignableTx,
} from "@/lib/solana/tx-executor";
import {
  SHARE_SCALE,
  buildAcceptAdminTransferIx,
  buildDistributeFeesIx,
  buildProposeAdminTransferIx,
  buildSetMintPauseIx,
  finalizeUnsignedTx,
  type DecodedBasket,
} from "@/lib/solana/vault-v2";
import { formatSolanaTxError } from "@/lib/solana/wallet-connector";

type SecurityBasketRow = {
  address: string;
  creator: string;
  basketId: string;
  tier: number;
  name: string;
  symbol: string;
  metaTag: string;
  shareMint: string;
  redeemOnly: boolean;
  mintFeeBps: number;
  redeemFeeBps: number;
  streamingFeeBps: number;
  kScale: string;
  dailyDecay1e18: string;
  lastFeeDay: string;
  pendingFeeShares: string;
  harvestedCreatorFeeShares: string;
  harvestedTreasuryFeeShares: string;
  unitsNonce: string;
  supplyCap: string;
  capExpiresAt: number;
  navPerShareUsd: number;
  creatorTotalEarnedUsd: number;
  protocolTotalEarnedUsd: number;
  vaultReady?: boolean;
  constituents: Array<{
    mint: string;
    vaultAta: string;
    baseUnits: string;
    decimals: number;
    isToken2022: boolean;
    writtenOff: boolean;
  }>;
};

type SecurityPayload = {
  deployed: boolean;
  programId: string;
  configPda: string | null;
  governancePda: string | null;
  config: {
    admin: string;
    guardian: string;
    riskKeeper: string;
    treasury: string;
    zapProtocolFeeBps: number;
    maxZapHostFeeBps: number;
    maxBasketFeeBps: number;
    maxStreamingFeeBps: number;
    creatorFeeShareBps: number;
    mintPaused: boolean;
    requireRevokedMintAuthority: boolean;
  } | null;
  governance: {
    pendingAdmin: string | null;
    hostFeeRecipient: string;
    adminTransferProposedAt: number;
    roleRotationsCount: string;
    lastRotationAt: number;
    uniqueRoleKeysCount: number;
    separationVerified: boolean;
  } | null;
  feeAccounts: {
    treasuryAddress: string;
    treasurySolLamports: string;
    hostFeeAddress: string;
    hostFeeSolLamports: string;
    totalHarvestedCreatorUsd: number;
    totalHarvestedTreasuryUsd: number;
    totalPendingFeesUsd: number;
  } | null;
  baskets: SecurityBasketRow[];
};

type Props = {
  connectedAddress: string;
  onConnectWallet: () => void;
  signTransaction: <T extends SignableTx>(tx: T) => Promise<T>;
  onNotify: (msg: string) => void;
};

function shortPk(pk: string): string {
  if (!pk || pk.length < 12) return pk || "—";
  return `${pk.slice(0, 6)}…${pk.slice(-5)}`;
}

function toDecoded(b: SecurityBasketRow): DecodedBasket {
  return {
    address: b.address,
    creator: b.creator,
    basketId: BigInt(b.basketId),
    tier: b.tier,
    bump: 0,
    shareBump: 0,
    redeemOnly: b.redeemOnly,
    mintFeeBps: b.mintFeeBps,
    redeemFeeBps: b.redeemFeeBps,
    streamingFeeBps: b.streamingFeeBps,
    name: b.name,
    symbol: b.symbol,
    metaTag: b.metaTag,
    shareMint: b.shareMint,
    kScale: BigInt(b.kScale),
    dailyDecay1e18: BigInt(b.dailyDecay1e18),
    lastFeeDay: BigInt(b.lastFeeDay),
    pendingFeeShares: BigInt(b.pendingFeeShares),
    unitsNonce: BigInt(b.unitsNonce),
    supplyCap: BigInt(b.supplyCap),
    capExpiresAt: b.capExpiresAt,
    constituents: b.constituents.map((c) => ({
      mint: c.mint,
      vaultAta: c.vaultAta,
      baseUnits: BigInt(c.baseUnits),
      decimals: c.decimals,
      isToken2022: c.isToken2022,
      writtenOff: c.writtenOff,
    })),
  };
}

export default function SecurityAdminConsole({
  connectedAddress,
  onConnectWallet,
  signTransaction,
  onNotify,
}: Props) {
  const [data, setData] = useState<SecurityPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [lastTx, setLastTx] = useState<{ sig: string; label: string } | null>(null);
  const [proposedAdminInput, setProposedAdminInput] = useState("");
  const abortRef = useRef<AbortController | null>(null);

  const loadGovernance = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await fetch("/api/v2/baskets", { cache: "no-store" });
      const json = (await res.json()) as SecurityPayload & { error?: string };
      if (!res.ok) throw new Error(json.error || "Unable to fetch governance state.");
      setData(json);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load security state.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const t = setTimeout(() => {
      void loadGovernance();
    }, 0);
    return () => clearTimeout(t);
  }, [loadGovernance]);

  useEffect(() => {
    const t = setTimeout(() => {
      setError("");
      setLastTx(null);
      setProposedAdminInput("");
    }, 0);
    return () => clearTimeout(t);
  }, [connectedAddress]);

  const cfg = data?.config;
  const gov = data?.governance;
  const fees = data?.feeAccounts;

  const isConnectedAdmin = Boolean(
    connectedAddress && cfg && connectedAddress === cfg.admin,
  );
  const isConnectedGuardian = Boolean(
    connectedAddress && cfg && connectedAddress === cfg.guardian,
  );
  const isConnectedKeeper = Boolean(
    connectedAddress && cfg && connectedAddress === cfg.riskKeeper,
  );
  const isConnectedPendingAdmin = Boolean(
    connectedAddress && gov?.pendingAdmin && connectedAddress === gov.pendingAdmin,
  );

  function cancelBusy() {
    abortRef.current?.abort();
    abortRef.current = null;
    setBusy("");
  }

  async function sendTx(ixs: Parameters<typeof finalizeUnsignedTx>[2], label: string) {
    if (!connectedAddress) return onConnectWallet();
    abortRef.current?.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;

    setBusy(label);
    setError("");
    try {
      const conn = makeBrowserRpcConnection();
      const signer = new PublicKey(connectedAddress);
      const built = await finalizeUnsignedTx(conn, signer, ixs);
      const sig = await signSendAndConfirmHttp({
        connection: conn,
        tx: built.transaction,
        lastValidBlockHeight: built.lastValidBlockHeight,
        signTransaction,
        walletAddress: connectedAddress,
        label,
        signal: ctrl.signal,
        onStatus: (s) => setBusy(`${label}: ${s}`),
      });
      setLastTx({ sig, label });
      onNotify(`${label} confirmed on Solana Devnet (${sig.slice(0, 8)}…).`);
      await loadGovernance();
    } catch (e) {
      setError(formatSolanaTxError(e));
    } finally {
      abortRef.current = null;
      setBusy("");
    }
  }

  async function handleHarvestVaultFees(b: SecurityBasketRow) {
    if (!cfg) return;
    if (!connectedAddress) return onConnectWallet();
    const caller = new PublicKey(connectedAddress);
    const dist = buildDistributeFeesIx({
      caller,
      basket: toDecoded(b),
      treasury: new PublicKey(cfg.treasury),
    });
    await sendTx([...dist.preIxs, dist.ix], `Harvest 60/40 Fees (${b.symbol})`);
  }

  async function handleTogglePause(nextPaused: boolean) {
    if (!connectedAddress) return onConnectWallet();
    const ix = buildSetMintPauseIx({
      authority: new PublicKey(connectedAddress),
      paused: nextPaused,
    });
    await sendTx([ix], nextPaused ? "Emergency Mint Pause" : "Resume Minting");
  }

  async function handleProposeAdmin() {
    if (!connectedAddress || !proposedAdminInput.trim()) return;
    try {
      const nextPk = new PublicKey(proposedAdminInput.trim());
      const ix = buildProposeAdminTransferIx({
        admin: new PublicKey(connectedAddress),
        proposedAdmin: nextPk,
      });
      await sendTx([ix], "Propose 2-Step Admin Transfer");
      setProposedAdminInput("");
    } catch (e) {
      setError(formatSolanaTxError(e));
    }
  }

  async function handleAcceptAdmin() {
    if (!connectedAddress) return;
    const ix = buildAcceptAdminTransferIx({
      newAdmin: new PublicKey(connectedAddress),
    });
    await sendTx([ix], "Accept 2-Step Admin Transfer");
  }

  const readyBaskets = (data?.baskets ?? []).filter((b) => b.vaultReady !== false);

  const roles = cfg
    ? [
        {
          domain: "1. Protocol Governance Admin",
          targetMainnet: "2-of-3 / 3-of-5 Squads v4 Multisig",
          pubkey: cfg.admin,
          canDo:
            "2-step admin handover, rotate role keys, resume paused mints, deploy Tier-0 Flagship baskets.",
          cannotDo:
            "CreatorStatic vaults are permanently immutable; Flagship rebalances require a 24h timelock + Guardian veto; exits cannot be paused.",
        },
        {
          domain: "2. Emergency Security Guardian",
          targetMainnet: "1-of-3 Independent Security Council",
          pubkey: cfg.guardian,
          canDo:
            "Instant 1-block Emergency Mint Pause, veto Flagship rebalances, write off provably SPL-frozen legs.",
          cannotDo:
            "Cannot unpause mints; cannot raise supply caps; cannot touch fees; cannot pause user burn-and-claim exits.",
        },
        {
          domain: "3. CoinGecko Risk & Zap Keeper",
          targetMainnet: "Scoped KMS Automated Worker",
          pubkey: cfg.riskKeeper,
          canDo:
            "Post 24h expiring CoinGecko 2% pool-depth supply caps, fill escrowed SOL Zaps, propose 24h-timelocked rebalances.",
          cannotDo:
            "Cannot unpause; cannot veto; cannot alter treasury/fees; worst-case compromise only tightens or pauses new mints.",
        },
        {
          domain: "4. Protocol Cold Fee Treasury",
          targetMainnet: "Squads Cold Treasury Vault",
          pubkey: cfg.treasury,
          canDo:
            "Passively receives 40% Creator Index / 100% Flagship fee shares + 0.20% SOL Zap protocol fees.",
          cannotDo:
            "Zero signing authority over any protocol instruction (passive cold vault).",
        },
        {
          domain: "5. Frontend & Blink Host Fee Vault",
          targetMainnet: "Dedicated Host Attribution Vault",
          pubkey: gov?.hostFeeRecipient ?? "—",
          canDo:
            "Passively receives 0.30% SOL Zap routing fees from web terminal & Solana Blinks.",
          cannotDo:
            "Zero signing authority over protocol state or vault constituent reserves.",
        },
      ]
    : [];

  return (
    <div className="lab-workspace">
      <div className="lab-hero-row">
        <div>
          <h1>
            <Chrome>Distributed admin</Chrome>{" "}
            <Neon className="h1-punch">&amp; fee security</Neon>
          </h1>
          <p className="lab-lead">
            Live on-chain 5-role separation, Emergency Mint Pause circuit breaker, exact fee-receiving
            wallets, and 2-step multisig handover.
          </p>
        </div>
        <HostBubble
          line={{
            who: "porky",
            text: "Five separate keys, unstoppable burn-and-claim exits, and Guardian can hit Emergency Pause in one block without ever being able to unpause.",
          }}
        />
      </div>

      {error && (
        <div className="lab-alert-error" role="alert">
          <span>{error}</span>
        </div>
      )}
      {busy && (
        <div className="lab-alert-info busy-with-cancel" role="status">
          <span>{busy}</span>
          <button type="button" className="lab-btn-ghost compact" onClick={cancelBusy}>
            <X size={13} /> Cancel
          </button>
        </div>
      )}
      {lastTx && !busy && (
        <div className="lab-alert-success" role="status">
          <Check size={15} />
          <span>
            {lastTx.label} confirmed —{" "}
            <a
              href={`https://explorer.solana.com/tx/${lastTx.sig}?cluster=devnet`}
              target="_blank"
              rel="noreferrer"
              className="inline-explorer-link"
            >
              View on Solana Explorer ({lastTx.sig.slice(0, 8)}…) <ExternalLink size={12} />
            </a>
          </span>
        </div>
      )}

      {/* TOP SECTION: LIVE STATUS + PROMINENT EMERGENCY CIRCUIT BREAKER */}
      <section className="lab-section" aria-label="Circuit breaker and 5-role status">
        <div className="lab-section-bar">
          <div>
            <h2>
              {gov?.separationVerified ? (
                <ShieldCheck size={18} className="inline-head-icon lab-pos" />
              ) : (
                <ShieldAlert size={18} className="inline-head-icon" />
              )}
              On-Chain 5-Domain Separation &amp; Emergency Circuit Breaker
            </h2>
            <p className="lab-sub">
              Verified directly from <code>ProtocolConfig</code> ({shortPk(data?.configPda ?? "")})
              and <code>GovernanceConfig</code> ({shortPk(data?.governancePda ?? "")}) on Solana Devnet.
            </p>
          </div>
          <div className="lab-header-actions">
            <span className={gov?.separationVerified ? "verdict-pill admit" : "verdict-pill watch"}>
              <Check size={12} />{" "}
              {gov?.separationVerified
                ? "5 / 5 DISTINCT ROLE KEYS VERIFIED"
                : loading
                  ? "VERIFYING ON-CHAIN…"
                  : "ROLE CHECK"}
            </span>
            <button
              type="button"
              className="lab-icon-action"
              onClick={() => void loadGovernance()}
              aria-label="Refresh on-chain governance"
            >
              <RefreshCw size={14} className={loading ? "spin" : ""} />
            </button>
          </div>
        </div>

        {cfg && fees && (
          <div className="lb-summary-strip tabular-nums">
            <div className="safety-kpi">
              <span>Global Mint Circuit Breaker</span>
              <strong className={cfg.mintPaused ? "lab-neg" : "lab-pos"}>
                {cfg.mintPaused ? "PAUSED (Exits Open)" : "ACTIVE · NORMAL"}
              </strong>
              <small>Unconditional Burn &amp; Claim is never pausable</small>
            </div>
            <div className="safety-kpi">
              <span>Protocol Treasury SOL + Shares</span>
              <strong>{(Number(BigInt(fees.treasurySolLamports)) / 1e9).toFixed(4)} SOL</strong>
              <small>+${fees.totalHarvestedTreasuryUsd.toFixed(2)} harvested vault shares</small>
            </div>
            <div className="safety-kpi">
              <span>Host / Blink Fee Vault</span>
              <strong>{(Number(BigInt(fees.hostFeeSolLamports)) / 1e9).toFixed(4)} SOL</strong>
              <small>0.30% SOL Zap routing fee vault</small>
            </div>
            <div className="safety-kpi">
              <span>Creator Fee Split (On-Chain)</span>
              <strong className="lab-pos">
                {(cfg.creatorFeeShareBps / 100).toFixed(0)}% Creator /{" "}
                {((10_000 - cfg.creatorFeeShareBps) / 100).toFixed(0)}% Proto
              </strong>
              <small>
                Hard ceilings: ≤{(cfg.maxBasketFeeBps / 100).toFixed(2)}% mint · ≤
                {(cfg.maxStreamingFeeBps / 100).toFixed(1)}%/yr
              </small>
            </div>
          </div>
        )}

        {/* PROMINENT ROLE-GATED EMERGENCY CIRCUIT BREAKER & HANDOVER */}
        <div className="sec-circuit-panel">
          <div className="sec-circuit-left">
            <div className="sec-circuit-head">
              <h3>Emergency Mint Pause &amp; Role-Gated Circuit Breaker</h3>
              <div className="sec-role-badges">
                {!connectedAddress && <span className="verdict-pill watch">WALLET NOT CONNECTED</span>}
                {connectedAddress && !isConnectedAdmin && !isConnectedGuardian && !isConnectedKeeper && (
                  <span className="verdict-pill watch">READ-ONLY ({shortPk(connectedAddress)})</span>
                )}
                {isConnectedAdmin && <span className="verdict-pill admit">CONNECTED: ADMIN</span>}
                {isConnectedGuardian && <span className="verdict-pill admit">CONNECTED: GUARDIAN</span>}
                {isConnectedKeeper && <span className="verdict-pill watch">CONNECTED: KEEPER</span>}
              </div>
            </div>
            <p className="lab-sub">
              <strong>Guardian</strong> ({shortPk(cfg?.guardian ?? "")}) or{" "}
              <strong>Admin</strong> ({shortPk(cfg?.admin ?? "")}) can trigger{" "}
              <strong>Emergency Mint Pause</strong> in 1 block. Only <strong>Admin</strong> can{" "}
              <strong>Resume Minting</strong>. Redemptions stay open in all states.
            </p>
            <div className="dual-btn-row" style={{ marginTop: "12px" }}>
              <button
                type="button"
                className={
                  !cfg?.mintPaused && (isConnectedAdmin || isConnectedGuardian)
                    ? "lab-btn-danger"
                    : "lab-btn-ghost"
                }
                disabled={
                  Boolean(busy) ||
                  (!isConnectedAdmin && !isConnectedGuardian) ||
                  Boolean(cfg?.mintPaused)
                }
                onClick={() => void handleTogglePause(true)}
              >
                <Lock size={14} /> Emergency Mint Pause
              </button>
              <button
                type="button"
                className={
                  cfg?.mintPaused && isConnectedAdmin ? "meta-btn-primary" : "lab-btn-ghost"
                }
                disabled={Boolean(busy) || !isConnectedAdmin || !cfg?.mintPaused}
                onClick={() => void handleTogglePause(false)}
              >
                <Unlock size={14} /> Resume Minting (Admin Only)
              </button>
            </div>
          </div>

          <div className="sec-circuit-right">
            <h3>2-Step Admin Ownership Handover</h3>
            <p className="lab-sub">
              Admin proposes a new Squads v4 multisig address; ownership transfers only after the
              new address signs acceptance.
            </p>
            <div className="preset-row" style={{ marginTop: "10px" }}>
              <input
                type="text"
                value={proposedAdminInput}
                onChange={(e) => setProposedAdminInput(e.target.value)}
                placeholder="New Squads v4 Multisig pubkey…"
                className="lab-input"
                aria-label="Proposed new admin public key"
                disabled={!isConnectedAdmin || Boolean(busy)}
              />
              <button
                type="button"
                className="lab-btn-primary"
                disabled={!isConnectedAdmin || !proposedAdminInput.trim() || Boolean(busy)}
                onClick={() => void handleProposeAdmin()}
              >
                Propose
              </button>
            </div>
            {gov?.pendingAdmin && (
              <div className="compose-gate-warning" style={{ marginTop: "10px" }}>
                <AlertTriangle size={15} />
                <span>
                  Pending Admin: <code>{shortPk(gov.pendingAdmin)}</code>
                </span>
                {isConnectedPendingAdmin && (
                  <button
                    type="button"
                    className="meta-btn-primary"
                    onClick={() => void handleAcceptAdmin()}
                  >
                    Accept Admin Role
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      </section>

      {/* 5 SEPARATED ROLES MATRIX */}
      <section className="lab-section" aria-label="Five separated governance roles">
        <div className="lab-section-bar">
          <div>
            <h2>5 Separated Role Keys</h2>
            <p className="lab-sub">
              Every operational domain uses a distinct Solana keypair enforced in Rust.
            </p>
          </div>
        </div>
        <div className="sec-roles-grid">
          {roles.map((r) => (
            <article key={r.domain} className="sec-role-card">
              <div className="sec-role-head">
                <strong>{r.domain}</strong>
                <span className="std-pill t22">{r.targetMainnet}</span>
              </div>
              <div className="sec-pubkey-row tabular-nums">
                <KeyRound size={13} />
                <code>{r.pubkey}</code>
                {r.pubkey !== "—" && (
                  <a
                    href={`https://explorer.solana.com/address/${r.pubkey}?cluster=devnet`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-explorer-link"
                  >
                    Explorer <ExternalLink size={11} />
                  </a>
                )}
              </div>
              <p className="sec-can">
                <b>Permitted:</b> {r.canDo}
              </p>
              <p className="sec-cannot">
                <b>Rust Guardrail:</b> {r.cannotDo}
              </p>
            </article>
          ))}
        </div>
      </section>

      {/* FEE ROUTING & PER-VAULT REVENUE LEDGER */}
      <section className="lab-section" aria-label="Fee receiving wallets and vault fee ledger">
        <div className="lab-section-bar">
          <div>
            <h2>Fee-Receiving Wallets &amp; 60/40 Split Ledger</h2>
            <p className="lab-sub">
              Fee distribution enforces creator ownership (60%) and cold treasury ownership (40%)
              directly on-chain. Any wallet can crank <strong>Harvest 60/40</strong> when pending
              shares accrue from new mints or SOL Zaps.
            </p>
          </div>
        </div>

        {readyBaskets.length > 0 &&
          readyBaskets.every((b) => BigInt(b.pendingFeeShares || "0") <= 0n) && (
            <div className="lab-alert-info" role="status">
              All previously accrued vault fees are harvested (0 pending shares). Run a SOL Zap or
              Atomic Mint on Vaults &amp; Trade to accrue fresh 60/40 fee shares, then click
              Harvest 60/40 here from any wallet.
            </div>
          )}

        <div className="lab-table-wrap">
          <table className="lab-table tabular-nums">
            <thead>
              <tr>
                <th>Index Vault</th>
                <th>Split Rule</th>
                <th>Creator Fee Wallet (60%)</th>
                <th>Protocol Treasury (40%)</th>
                <th className="num">Harvested ($)</th>
                <th className="num">Pending Shares</th>
                <th className="num">Permissionless Crank</th>
              </tr>
            </thead>
            <tbody>
              {readyBaskets.map((b) => {
                const pendingRaw = BigInt(b.pendingFeeShares || "0");
                const pendingNum = Number(pendingRaw) / Number(SHARE_SCALE);
                const pendingDisplay =
                  pendingRaw > 0n && pendingNum < 0.0001
                    ? pendingNum.toFixed(6)
                    : pendingNum.toFixed(4);
                const harvestedUsd =
                  ((Number(BigInt(b.harvestedCreatorFeeShares)) +
                    Number(BigInt(b.harvestedTreasuryFeeShares))) /
                    Number(SHARE_SCALE)) *
                  b.navPerShareUsd;
                return (
                  <tr key={b.address}>
                    <td>
                      <strong>{b.name}</strong>{" "}
                      <span className="meta-symbol-pill">${b.symbol}</span>
                    </td>
                    <td>
                      <span className={b.tier === 1 ? "std-pill t22" : "std-pill spl"}>
                        {b.tier === 1 ? "60% Creator / 40% Proto" : "100% Protocol"}
                      </span>
                    </td>
                    <td>
                      {b.tier === 1 ? (
                        <a
                          href={`https://explorer.solana.com/address/${b.creator}?cluster=devnet`}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-explorer-link"
                        >
                          {shortPk(b.creator)} <ExternalLink size={11} />
                        </a>
                      ) : (
                        <span className="lab-muted">N/A (Flagship)</span>
                      )}
                    </td>
                    <td>
                      <a
                        href={`https://explorer.solana.com/address/${cfg?.treasury ?? ""}?cluster=devnet`}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-explorer-link"
                      >
                        {shortPk(cfg?.treasury ?? "")} <ExternalLink size={11} />
                      </a>
                    </td>
                    <td className="num">${harvestedUsd.toFixed(2)}</td>
                    <td className="num">{pendingDisplay}</td>
                    <td className="num">
                      <button
                        type="button"
                        className="row-add-btn"
                        disabled={Boolean(busy) || pendingRaw <= 0n}
                        title={
                          pendingRaw <= 0n
                            ? "No unharvested fees pending — Zap or Mint this vault first"
                            : `Harvest accrued fee shares for ${b.symbol}`
                        }
                        onClick={() => void handleHarvestVaultFees(b)}
                      >
                        Harvest 60/40
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* NON-CUSTODIAL INVARIANTS */}
      <section className="lab-section" aria-label="Non-custodial invariants">
        <div className="sec-proof-box">
          <h3>Non-Custodial Solvency &amp; Exit Guarantees</h3>
          <ul className="sec-proof-list">
            <li>
              <b>Immutable Creator Vaults:</b> Creator indexes (<code>TIER_CREATOR_STATIC</code>)
              permanently reject rebalance proposals, leaving zero outflow path from vault token
              accounts outside user redemptions.
            </li>
            <li>
              <b>Timelocked Flagship Governance:</b> Flagship rules-based vaults (<code>CULT20</code>)
              enforce a 24-hour rebalance timelock, 50% max leg step cap, and 1-block independent
              Guardian veto — giving every holder a full 24h window to exit unconditionally.
            </li>
            <li>
              <b>Unstoppable 2-Step Exit:</b> <code>burn_for_claim</code> and{" "}
              <code>claim_constituents</code> intentionally omit pause, redeem-only, and cap-expiry
              checks so users can always reclaim 100% of underlying tokens.
            </li>
            <li>
              <b>2-Step Admin Handover:</b> Transferring protocol admin requires both current admin
              proposal and new Squads multisig acceptance while enforcing 5-key non-collision.
            </li>
          </ul>
        </div>
      </section>
    </div>
  );
}
