"use client";

import { useCallback, useEffect, useState } from "react";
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
} from "lucide-react";
import { Connection, PublicKey, Transaction } from "@solana/web3.js";
import { HostBubble } from "@/components/app/hosts";
import { Chrome, Neon } from "@/components/landing/ui";
import {
  SHARE_SCALE,
  buildAcceptAdminTransferIx,
  buildDistributeFeesIx,
  buildProposeAdminTransferIx,
  buildSetMintPauseIx,
  encodeBase58,
  finalizeUnsignedTx,
  type DecodedBasket,
} from "@/lib/solana/vault-v2";
import { formatSolanaTxError } from "@/lib/solana/wallet-connector";

type SignableTx = Transaction;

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
  const [proposedAdminInput, setProposedAdminInput] = useState("");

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

  const cfg = data?.config;
  const gov = data?.governance;
  const fees = data?.feeAccounts;

  const isConnectedAdmin = Boolean(
    connectedAddress && cfg && connectedAddress === cfg.admin,
  );
  const isConnectedGuardian = Boolean(
    connectedAddress && cfg && connectedAddress === cfg.guardian,
  );
  const isConnectedPendingAdmin = Boolean(
    connectedAddress && gov?.pendingAdmin && connectedAddress === gov.pendingAdmin,
  );

  async function sendTx(ixs: Parameters<typeof finalizeUnsignedTx>[2], label: string) {
    if (!connectedAddress) return onConnectWallet();
    setBusy(label);
    setError("");
    try {
      const conn = new Connection(`${window.location.origin}/api/rpc`, "confirmed");
      const signer = new PublicKey(connectedAddress);
      const built = await finalizeUnsignedTx(conn, signer, ixs);
      const signed = await signTransaction(built.transaction);
      const sig = await conn.sendRawTransaction(signed.serialize(), {
        skipPreflight: false,
        maxRetries: 3,
      });
      await conn.confirmTransaction(
        {
          signature: sig,
          blockhash: built.transaction.recentBlockhash!,
          lastValidBlockHeight: built.lastValidBlockHeight,
        },
        "confirmed",
      );
      onNotify(`${label} confirmed (${encodeBase58(Buffer.from(sig.slice(0, 6))) && sig.slice(0, 8)}…).`);
      await loadGovernance();
    } catch (e) {
      setError(formatSolanaTxError(e));
    } finally {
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

  const roles = cfg
    ? [
        {
          domain: "1. Protocol Governance Admin",
          targetMainnet: "2-of-3 / 3-of-5 Squads v4 Multisig",
          pubkey: cfg.admin,
          canDo:
            "2-step admin handover, rotate role keys, unpause mints, deploy Tier-0 Flagship baskets.",
          cannotDo:
            "ZERO withdrawal access to vault token accounts; cannot pause exits; cannot exceed immutable Rust fee caps.",
        },
        {
          domain: "2. Emergency Security Guardian",
          targetMainnet: "1-of-3 Independent Security Council",
          pubkey: cfg.guardian,
          canDo:
            "Instant 1-block set_mint_pause(true), veto Flagship rebalances, write off provably SPL-frozen legs.",
          cannotDo:
            "Cannot unpause; cannot raise supply caps; cannot touch fees; cannot pause burn_for_claim exits.",
        },
        {
          domain: "3. CoinGecko Risk & Zap Keeper",
          targetMainnet: "Scoped KMS Automated Worker",
          pubkey: cfg.riskKeeper,
          canDo:
            "Post 24h expiring CoinGecko 2% pool-depth supply caps, fill escrowed SOL Zaps, propose 24h-timelocked rebalances.",
          cannotDo:
            "Cannot unpause; cannot veto; cannot alter treasury/fees; worst-case compromise only pauses new mints.",
        },
        {
          domain: "4. Protocol Cold Fee Treasury",
          targetMainnet: "Squads Cold Treasury Vault",
          pubkey: cfg.treasury,
          canDo:
            "Passively receives 40% CreatorIndex / 100% Flagship fee shares + 0.20% SOL Zap protocol fees.",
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
            Live on-chain role separation, exact fee-receiving accounts, 2-step governance handover,
            and non-custodial solvency guarantees for mainnet readiness.
          </p>
        </div>
        <HostBubble
          line={{
            who: "porky",
            text: "Five separate keys, zero backdoor sweep functions, and user exits stay open even if every admin goes on vacation in Miami.",
          }}
        />
      </div>

      {error && (
        <div className="lab-alert-error" role="alert">
          {error}
        </div>
      )}
      {busy && (
        <div className="lab-alert-info" role="status">
          {busy}…
        </div>
      )}

      {/* TOP VERIFICATION BANNER */}
      <section className="lab-section" aria-label="On-chain separation of duties status">
        <div className="lab-section-bar">
          <div>
            <h2>
              {gov?.separationVerified ? (
                <ShieldCheck size={18} className="inline-head-icon lab-pos" />
              ) : (
                <ShieldAlert size={18} className="inline-head-icon" />
              )}
              On-Chain 5-Domain Separation of Duties
            </h2>
            <p className="lab-sub">
              Verified directly from `ProtocolConfig` ({shortPk(data?.configPda ?? "")}) &amp;{" "}
              `GovernanceConfig` ({shortPk(data?.governancePda ?? "")}) on Solana Devnet.
            </p>
          </div>
          <div className="lab-header-actions">
            <span
              className={
                gov?.separationVerified
                  ? "verdict-pill admit"
                  : "verdict-pill watch"
              }
            >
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
              <strong>
                {(Number(BigInt(fees.treasurySolLamports)) / 1e9).toFixed(4)} SOL
              </strong>
              <small>
                +${fees.totalHarvestedTreasuryUsd.toFixed(2)} harvested vault shares
              </small>
            </div>
            <div className="safety-kpi">
              <span>Host / Blink Fee Vault</span>
              <strong>
                {(Number(BigInt(fees.hostFeeSolLamports)) / 1e9).toFixed(4)} SOL
              </strong>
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

        {/* 5 SEPARATED ROLES MATRIX */}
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
              `distribute_fees` enforces `creator_share_ata.owner == basket.creator` (60%) and
              `treasury_share_ata.owner == config.treasury` (40%) directly in BPF bytecode. Anyone
              can crank harvest without redirecting funds.
            </p>
          </div>
        </div>

        {data && (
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
                {data.baskets.map((b) => {
                  const pendingNum =
                    Number(BigInt(b.pendingFeeShares)) / Number(SHARE_SCALE);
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
                      <td className="num">{pendingNum.toFixed(4)}</td>
                      <td className="num">
                        <button
                          type="button"
                          className="row-add-btn"
                          disabled={Boolean(busy) || pendingNum <= 0}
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
        )}
      </section>

      {/* NON-CUSTODIAL INVARIANTS + LIVE ADMIN/GUARDIAN CONTROLS */}
      <section className="lab-section" aria-label="Non-custodial invariants and emergency controls">
        <div className="sec-bottom-grid">
          <div className="sec-proof-box">
            <h3>Why User Funds Cannot Be Stolen or Locked</h3>
            <ul className="sec-proof-list">
              <li>
                <b>Zero Admin Drain Path:</b> `vault_ata` authorities are PDA-owned (`[&quot;basket&quot;, creator, id]`) and the program contains zero instructions allowing `admin`, `guardian`, `treasury`, or `risk_keeper` to sweep constituent tokens.
              </li>
              <li>
                <b>Unstoppable 2-Step Exit:</b> `burn_for_claim` and `claim_constituents` deliberately omit `mint_paused`, `redeem_only`, and `cap_expires_at` checks — users can always redeem 100% of underlying tokens even during a global emergency pause.
              </li>
              <li>
                <b>Immutable Creator Baskets:</b> `TIER_CREATOR_STATIC` vaults permanently reject `propose_rebalance` (`StaticBasketImmutable`), preventing bait-and-switch rug swaps by index creators.
              </li>
              <li>
                <b>2-Step Ownership Handover:</b> `propose_admin_transfer` requires explicit `accept_admin_transfer` signature from the new Squads multisig while checking 5-key role non-collision.
              </li>
            </ul>
          </div>

          <div className="sec-ops-box">
            <h3>Role-Gated Circuit Breaker &amp; 2-Step Handover</h3>
            <p className="lab-sub">
              Connected wallet:{" "}
              <code>{connectedAddress ? shortPk(connectedAddress) : "Not connected"}</code>{" "}
              {isConnectedAdmin && <span className="verdict-pill admit">ADMIN</span>}
              {isConnectedGuardian && <span className="verdict-pill watch">GUARDIAN</span>}
            </p>

            <div className="dual-btn-row" style={{ marginTop: "12px" }}>
              <button
                type="button"
                className="lab-btn-ghost"
                disabled={
                  Boolean(busy) ||
                  (!isConnectedAdmin && !isConnectedGuardian) ||
                  Boolean(cfg?.mintPaused)
                }
                onClick={() => void handleTogglePause(true)}
              >
                <Lock size={14} /> Pause Mints (Admin/Guardian)
              </button>
              <button
                type="button"
                className="lab-btn-ghost"
                disabled={Boolean(busy) || !isConnectedAdmin || !cfg?.mintPaused}
                onClick={() => void handleTogglePause(false)}
              >
                <Unlock size={14} /> Resume Mints (Admin Only)
              </button>
            </div>

            <div className="sec-handover-block">
              <label className="lab-field">
                <span>Propose 2-Step Admin Transfer (Squads Multisig Pubkey)</span>
                <div className="preset-row">
                  <input
                    type="text"
                    value={proposedAdminInput}
                    onChange={(e) => setProposedAdminInput(e.target.value)}
                    placeholder="Enter new Squads v4 Multisig address…"
                    className="lab-input"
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
              </label>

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
        </div>
      </section>
    </div>
  );
}
