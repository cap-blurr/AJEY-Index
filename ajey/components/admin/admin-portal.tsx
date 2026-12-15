"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Eye,
  ExternalLink,
  KeyRound,
  Lock,
  LogOut,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Unlock,
  Wallet,
  X,
} from "lucide-react";
import { PublicKey } from "@solana/web3.js";
import { Chrome, Neon } from "@/components/landing/ui";
import {
  makeBrowserRpcConnection,
  signSendAndConfirmHttp,
  type SignableTx,
} from "@/lib/solana/tx-executor";
import {
  buildAcceptAdminTransferIx,
  buildProposeAdminTransferIx,
  buildSetMintPauseIx,
  finalizeUnsignedTx,
} from "@/lib/solana/vault-v2";
import {
  WALLET_STORAGE_KEY,
  clearSavedWalletSession,
  connectSolanaWallet,
  discoverWalletOptions,
  extractSwitchedAccountAddress,
  formatSolanaTxError,
  resolveAllProvidersForKind,
  type InjectedSolanaProvider,
  type WalletKind,
  type WalletOption,
} from "@/lib/solana/wallet-connector";

type AdminGovernancePayload = {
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
    keeperReserveAddress?: string;
    keeperReserveSolLamports?: string;
    totalHarvestedCreatorSol?: number;
    totalPendingCreatorSol?: number;
    totalHarvestedTreasuryUsd: number;
  } | null;
};

function shortPk(pk: string): string {
  if (!pk || pk.length < 12) return pk || "—";
  return `${pk.slice(0, 6)}…${pk.slice(-5)}`;
}

export default function AdminPortal() {
  const providerRef = useRef<InjectedSolanaProvider | undefined>(undefined);
  const walletKindRef = useRef<WalletKind | null>(null);
  const addressRef = useRef("");
  const abortRef = useRef<AbortController | null>(null);
  const submittingRef = useRef(false);

  const [address, setAddress] = useState("");
  const [walletOptions, setWalletOptions] = useState<WalletOption[]>([]);
  const [connecting, setConnecting] = useState(false);
  const [judgeAuditMode, setJudgeAuditMode] = useState(false);

  const [data, setData] = useState<AdminGovernancePayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [proposedAdminInput, setProposedAdminInput] = useState("");
  const [lastTx, setLastTx] = useState<{ sig: string; label: string } | null>(null);

  const loadGovernance = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await fetch("/api/v2/baskets", { cache: "no-store" });
      const json = (await res.json()) as AdminGovernancePayload & { error?: string };
      if (!res.ok) throw new Error(json.error || "Unable to load on-chain governance.");
      setData(json);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to load governance state.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const t = setTimeout(() => {
      setWalletOptions(discoverWalletOptions());
      void loadGovernance();
    }, 0);
    try {
      const savedKind = localStorage.getItem(WALLET_STORAGE_KEY) as WalletKind | null;
      if (savedKind) {
        walletKindRef.current = savedKind;
        void connectSolanaWallet(savedKind, true)
          .then(({ provider: p, address: addr }) => {
            providerRef.current = p;
            addressRef.current = addr;
            setAddress(addr);
          })
          .catch(() => {});
      }
    } catch {
      // ignore
    }
    return () => clearTimeout(t);
  }, [loadGovernance]);

  // Instant Phantom account switch detection for Admin <-> Guardian handover.
  // Only active while a wallet session is explicitly signed in — never auto-reconnect after Sign Out.
  useEffect(() => {
    if (!address) return;
    const kind = walletKindRef.current;
    if (!kind) return;
    const providers = resolveAllProvidersForKind(kind);
    if (providerRef.current && !providers.includes(providerRef.current)) {
      providers.unshift(providerRef.current);
    }

    const syncLive = async (allowConnect: boolean) => {
      if (!walletKindRef.current || !addressRef.current) return;
      for (const cand of providers) {
        const key = cand.publicKey?.toString?.()?.trim() ?? "";
        if (key && key !== addressRef.current) {
          providerRef.current = cand;
          addressRef.current = key;
          setAddress(key);
          return;
        }
      }
      if (!allowConnect) return;
      for (const cand of providers) {
        try {
          const res = await cand.connect({ onlyIfTrusted: true });
          if (!walletKindRef.current || !addressRef.current) return;
          const key =
            (res && typeof res === "object" && "publicKey" in res
              ? res.publicKey?.toString?.()
              : null) ??
            cand.publicKey?.toString?.() ??
            "";
          if (key.trim() && key.trim() !== addressRef.current) {
            providerRef.current = cand;
            addressRef.current = key.trim();
            setAddress(key.trim());
            return;
          }
        } catch {
          // ignore
        }
      }
    };

    const onAccountChanged = (arg?: unknown) => {
      if (!walletKindRef.current || !addressRef.current) return;
      const parsed = extractSwitchedAccountAddress(arg, providerRef.current?.publicKey);
      if (parsed.kind === "switched") {
        addressRef.current = parsed.address;
        setAddress(parsed.address);
      } else {
        void syncLive(true);
      }
    };

    const onDisconnect = () => {
      clearSavedWalletSession();
      providerRef.current = undefined;
      walletKindRef.current = null;
      addressRef.current = "";
      setAddress("");
    };

    for (const p of providers) {
      p.on?.("accountChanged", onAccountChanged);
      p.on?.("disconnect", onDisconnect);
    }
    const onFocus = () => void syncLive(true);
    window.addEventListener("focus", onFocus);
    const poll = window.setInterval(() => void syncLive(false), 1400);

    return () => {
      for (const p of providers) {
        p.removeListener?.("accountChanged", onAccountChanged);
        p.removeListener?.("disconnect", onDisconnect);
        p.off?.("accountChanged", onAccountChanged);
        p.off?.("disconnect", onDisconnect);
      }
      window.removeEventListener("focus", onFocus);
      window.clearInterval(poll);
    };
  }, [address]);

  async function handleConnect(kind: WalletKind) {
    setError("");
    setConnecting(true);
    try {
      const { provider: p, address: addr } = await connectSolanaWallet(kind, false);
      providerRef.current = p;
      walletKindRef.current = kind;
      addressRef.current = addr;
      setAddress(addr);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Wallet sign-in declined.");
    } finally {
      setConnecting(false);
    }
  }

  async function handleDisconnect() {
    const activeProvider = providerRef.current;
    clearSavedWalletSession();
    providerRef.current = undefined;
    walletKindRef.current = null;
    addressRef.current = "";
    setAddress("");
    try {
      await activeProvider?.disconnect?.();
    } catch {
      // ignore
    }
  }

  const signTransaction = useCallback(async <T extends SignableTx>(tx: T): Promise<T> => {
    if (!providerRef.current?.signTransaction) {
      throw new Error("Connect an authorized Admin or Guardian wallet first.");
    }
    return providerRef.current.signTransaction(tx);
  }, []);

  function beginTx(): AbortController {
    abortRef.current?.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    return ctrl;
  }

  function cancelBusy() {
    abortRef.current?.abort();
    abortRef.current = null;
    setBusy("");
    submittingRef.current = false;
  }

  const cfg = data?.config ?? null;
  const gov = data?.governance ?? null;
  const fees = data?.feeAccounts ?? null;

  const isAdmin = Boolean(address && cfg?.admin === address);
  const isGuardian = Boolean(address && cfg?.guardian === address);
  const isKeeper = Boolean(address && cfg?.riskKeeper === address);
  const isPendingAdmin = Boolean(address && gov?.pendingAdmin === address);
  const isAuthorizedOperator = isAdmin || isGuardian || isKeeper || isPendingAdmin;

  async function handleTogglePause(pause: boolean) {
    if (submittingRef.current || !address || !cfg) return;
    submittingRef.current = true;
    const ctrl = beginTx();
    setError("");
    setBusy(
      pause
        ? "Signing Emergency Mint Pause on Solana Devnet…"
        : "Signing Admin Resume Minting on Solana Devnet…",
    );
    try {
      const connection = makeBrowserRpcConnection();
      const authority = new PublicKey(address);
      const ix = buildSetMintPauseIx({ authority, paused: pause });
      const built = await finalizeUnsignedTx(connection, authority, [ix]);
      const label = pause ? "Emergency Mint Pause" : "Resume Minting (Admin)";
      const sig = await signSendAndConfirmHttp({
        connection,
        tx: built.transaction,
        lastValidBlockHeight: built.lastValidBlockHeight,
        signTransaction,
        walletAddress: address,
        label,
        signal: ctrl.signal,
        onStatus: (s) => setBusy(`${label}: ${s}`),
      });
      setLastTx({ sig, label });
      await loadGovernance();
    } catch (e) {
      setError(formatSolanaTxError(e));
    } finally {
      abortRef.current = null;
      setBusy("");
      submittingRef.current = false;
    }
  }

  async function handleProposeAdmin() {
    if (submittingRef.current || !address) return;
    let targetPk: PublicKey;
    try {
      targetPk = new PublicKey(proposedAdminInput.trim());
    } catch {
      setError("Enter a valid Solana base58 public key for the new Admin multisig.");
      return;
    }
    submittingRef.current = true;
    const ctrl = beginTx();
    setError("");
    setBusy("Submitting 2-step Admin transfer proposal on Devnet…");
    try {
      const connection = makeBrowserRpcConnection();
      const adminPk = new PublicKey(address);
      const ix = buildProposeAdminTransferIx({ admin: adminPk, proposedAdmin: targetPk });
      const built = await finalizeUnsignedTx(connection, adminPk, [ix]);
      const sig = await signSendAndConfirmHttp({
        connection,
        tx: built.transaction,
        lastValidBlockHeight: built.lastValidBlockHeight,
        signTransaction,
        walletAddress: address,
        label: `Propose Admin (${shortPk(targetPk.toBase58())})`,
        signal: ctrl.signal,
        onStatus: (s) => setBusy(`Propose Admin: ${s}`),
      });
      setLastTx({ sig, label: "Propose 2-Step Admin Transfer" });
      setProposedAdminInput("");
      await loadGovernance();
    } catch (e) {
      setError(formatSolanaTxError(e));
    } finally {
      abortRef.current = null;
      setBusy("");
      submittingRef.current = false;
    }
  }

  async function handleAcceptAdmin() {
    if (submittingRef.current || !address) return;
    submittingRef.current = true;
    const ctrl = beginTx();
    setError("");
    setBusy("Accepting 2-step Admin ownership transfer…");
    try {
      const connection = makeBrowserRpcConnection();
      const newAdminPk = new PublicKey(address);
      const ix = buildAcceptAdminTransferIx({ newAdmin: newAdminPk });
      const built = await finalizeUnsignedTx(connection, newAdminPk, [ix]);
      const sig = await signSendAndConfirmHttp({
        connection,
        tx: built.transaction,
        lastValidBlockHeight: built.lastValidBlockHeight,
        signTransaction,
        walletAddress: address,
        label: "Accept Admin Transfer",
        signal: ctrl.signal,
        onStatus: (s) => setBusy(`Accept Admin: ${s}`),
      });
      setLastTx({ sig, label: "Accept Admin Transfer" });
      await loadGovernance();
    } catch (e) {
      setError(formatSolanaTxError(e));
    } finally {
      abortRef.current = null;
      setBusy("");
      submittingRef.current = false;
    }
  }

  const roleCards =
    cfg && gov
      ? [
          {
            num: 1,
            title: "Protocol Governance Admin",
            badge: "2-of-3 / 3-of-5 Squads v4 Multisig",
            pubkey: cfg.admin,
            permitted:
              "2-step admin handover, rotate role keys, resume paused mints, deploy Flagship baskets.",
            guardrail:
              "Creator vaults are immutable; exits and SOL sells can never be paused.",
          },
          {
            num: 2,
            title: "Emergency Security Guardian",
            badge: "1-of-3 Independent Security Council",
            pubkey: cfg.guardian,
            permitted:
              "Instant 1-block Emergency Mint Pause, veto Flagship rebalances, write off SPL-frozen legs.",
            guardrail:
              "Cannot unpause mints, raise supply caps, touch fees, or pause user exits.",
          },
          {
            num: 3,
            title: "CoinGecko Risk & Zap Keeper",
            badge: "Scoped KMS Automated Worker",
            pubkey: cfg.riskKeeper,
            permitted:
              "Post 24h CoinGecko 2% pool-depth caps, settle SOL Zaps/Sells, and convert creator SOL fees.",
            guardrail:
              "Cannot unpause mints, veto, or alter treasury/fees; worst-case compromise only tightens caps.",
          },
          {
            num: 4,
            title: "Protocol Cold Fee Treasury",
            badge: "Squads Cold Treasury Vault",
            pubkey: cfg.treasury,
            permitted:
              "Passively receives 40% Creator Index / 100% Flagship protocol fees + 0.20% SOL Zap fees.",
            guardrail: "Zero signing authority over any protocol instruction (passive cold vault).",
          },
          {
            num: 5,
            title: "Frontend & Blink Host Fee Vault",
            badge: "Dedicated Host Attribution Vault",
            pubkey: gov.hostFeeRecipient,
            permitted:
              "Passively receives 0.30% SOL Zap routing fees from web terminal & Solana Blinks.",
            guardrail: "Zero signing authority over protocol state or vault constituent reserves.",
          },
        ]
      : [];

  return (
    <div className="admin-portal-root">
      {/* DEDICATED ISOLATED PROTOCOL OPS HEADER (SEPARATE FROM USER APP) */}
      <header className="admin-portal-header">
        <div className="admin-brand-group">
          <Link href="/" className="brand-button" aria-label="AjeyMarkets landing">
            <span className="logo">
              <Chrome className="logo-aj">AJEY</Chrome>
              <Neon className="logo-mk">Markets</Neon>
            </span>
          </Link>
          <span className="admin-ops-badge">
            <ShieldCheck size={13} /> ADMIN &amp; GUARDIAN OPS
          </span>
        </div>

        <div className="admin-header-actions">
          <Link href="/app/discover" className="lab-btn-ghost compact">
            <ArrowLeft size={13} /> User App
          </Link>
          <Link href="/" className="lab-btn-ghost compact">
            <LogOut size={13} /> Landing
          </Link>
          {address ? (
            <>
              <span className="wallet-button connected" title={`Signed in: ${address}`}>
                <Wallet size={14} />
                <span className="tabular-nums">{shortPk(address)}</span>
              </span>
              <button
                type="button"
                className="logout-landing-btn"
                onClick={() => void handleDisconnect()}
                title="Sign out of Admin Console"
              >
                <LogOut size={13} /> Sign Out
              </button>
            </>
          ) : (
            <button
              type="button"
              className="wallet-button"
              disabled={connecting}
              onClick={() => void handleConnect("Phantom")}
            >
              <Wallet size={14} /> {connecting ? "Connecting…" : "Sign In with Phantom"}
            </button>
          )}
        </div>
      </header>

      <main className="admin-portal-main">
        <div className="lab-header-row">
          <div>
            <h1>
              <Chrome>Protocol</Chrome> <Neon className="h1-punch">admin console</Neon>
            </h1>
            <p className="lab-lead">
              Isolated governance &amp; emergency security console separated from the public trader
              app. Write controls require on-chain Admin or Guardian signature.
            </p>
          </div>
          <div className="lab-header-actions">
            <span className={gov?.separationVerified ? "verdict-pill admit" : "verdict-pill watch"}>
              <Check size={12} />{" "}
              {gov?.separationVerified
                ? "5 / 5 DISTINCT ROLE KEYS VERIFIED"
                : loading
                  ? "VERIFYING…"
                  : "ROLE CHECK"}
            </span>
            <button
              type="button"
              className="lab-btn-ghost"
              onClick={() => void loadGovernance()}
              disabled={loading}
            >
              <RefreshCw size={14} className={loading ? "spin" : ""} /> Refresh
            </button>
          </div>
        </div>

        {error && (
          <div className="lab-alert-error" role="alert">
            {error}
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
                Solana Explorer ({lastTx.sig.slice(0, 8)}…) <ExternalLink size={12} />
              </a>
            </span>
          </div>
        )}

        {/* WALLET ROLE-GATE LOGIN SCREEN WHEN NOT AUTHORIZED */}
        {!isAuthorizedOperator && (
          <section className="lab-section admin-login-gate" aria-label="Admin and Guardian wallet login">
            <div className="admin-gate-icon" aria-hidden="true">
              <ShieldAlert size={28} />
            </div>
            <h2>
              {address
                ? "Connected Wallet Is Not an Authorized Operator"
                : "Admin / Guardian Wallet Sign-In Required"}
            </h2>
            <p className="lab-sub admin-gate-copy">
              {address ? (
                <>
                  Signed in as <code>{shortPk(address)}</code> (Standard User). Switch your active
                  account in Phantom to <strong>Ajey Guardian</strong> (
                  <code>{shortPk(cfg?.guardian ?? "")}</code>) for Emergency Pause or{" "}
                  <strong>Ajey Admin</strong> (<code>{shortPk(cfg?.admin ?? "")}</code>) for full
                  governance controls.
                </>
              ) : (
                <>
                  Connect the on-chain <strong>Emergency Guardian</strong> or{" "}
                  <strong>Protocol Admin</strong> wallet on Solana Devnet to unlock circuit breaker
                  and role management controls.
                </>
              )}
            </p>

            <div className="admin-gate-wallets">
              {(walletOptions.length > 0
                ? walletOptions.filter((w) => w.installed)
                : [{ kind: "Phantom" as WalletKind, label: "Phantom", installed: true }]
              ).map((opt) => (
                <button
                  key={opt.kind}
                  type="button"
                  className="meta-btn-primary"
                  disabled={connecting}
                  onClick={() => void handleConnect(opt.kind)}
                >
                  <Wallet size={15} /> Connect {opt.label}
                </button>
              ))}
              <button
                type="button"
                className="meta-btn-secondary"
                onClick={() => setJudgeAuditMode((v) => !v)}
              >
                <Eye size={14} />{" "}
                {judgeAuditMode ? "Hide Read-Only Audit" : "Judge Read-Only Audit View"}
              </button>
              <Link href="/app/dashboard" className="lab-btn-ghost">
                Go to User Dashboard <ArrowRight size={14} />
              </Link>
            </div>
          </section>
        )}

        {/* OPERATOR CONSOLE (UNLOCKED FOR ADMIN/GUARDIAN, OR READ-ONLY FOR JUDGES) */}
        {(isAuthorizedOperator || judgeAuditMode) && cfg && fees && (
          <>
            <section className="lab-section" aria-label="Circuit breaker and protocol reserves">
              <div className="dash-kpi-grid tabular-nums" style={{ marginBottom: "18px" }}>
                <div className="dash-kpi-card">
                  <span>Global Mint Circuit Breaker</span>
                  <strong className={cfg.mintPaused ? "lab-neg" : "lab-pos"}>
                    {cfg.mintPaused ? "PAUSED · EXITS OPEN" : "ACTIVE · NORMAL"}
                  </strong>
                  <small>SOL sell exits stay 100% open</small>
                </div>
                <div className="dash-kpi-card">
                  <span>Cold Fee Treasury</span>
                  <strong>{(Number(BigInt(fees.treasurySolLamports)) / 1e9).toFixed(4)} SOL</strong>
                  <small>+${fees.totalHarvestedTreasuryUsd.toFixed(2)} protocol share</small>
                </div>
                <div className="dash-kpi-card">
                  <span>Host / Blink Fee Vault</span>
                  <strong>{(Number(BigInt(fees.hostFeeSolLamports)) / 1e9).toFixed(4)} SOL</strong>
                  <small>0.30% SOL Zap routing fees</small>
                </div>
                <div className="dash-kpi-card">
                  <span>Keeper SOL Liquidity Reserve</span>
                  <strong>
                    {fees.keeperReserveSolLamports
                      ? `${(Number(BigInt(fees.keeperReserveSolLamports)) / 1e9).toFixed(4)} SOL`
                      : "Active"}
                  </strong>
                  <small>
                    Pending creator SOL: {(fees.totalPendingCreatorSol ?? 0).toFixed(4)} SOL
                  </small>
                </div>
              </div>

              <div className="sec-circuit-panel">
                <div className="sec-circuit-left">
                  <div className="sec-circuit-head">
                    <h3>Emergency Mint Pause &amp; Role-Gated Circuit Breaker</h3>
                    <div className="sec-role-badges">
                      {!isAuthorizedOperator && (
                        <span className="verdict-pill watch">READ-ONLY JUDGE AUDIT</span>
                      )}
                      {isAdmin && <span className="verdict-pill admit">CONNECTED: ADMIN</span>}
                      {isGuardian && <span className="verdict-pill admit">CONNECTED: GUARDIAN</span>}
                      {isKeeper && <span className="verdict-pill watch">CONNECTED: KEEPER</span>}
                    </div>
                  </div>
                  <p className="lab-sub">
                    <strong>Guardian</strong> ({shortPk(cfg.guardian)}) or <strong>Admin</strong> (
                    {shortPk(cfg.admin)}) can trigger <strong>Emergency Mint Pause</strong> in 1
                    block. Only <strong>Admin</strong> can <strong>Resume Minting</strong>.
                  </p>
                  <div className="dual-btn-row" style={{ marginTop: "12px" }}>
                    <button
                      type="button"
                      className={
                        !cfg.mintPaused && (isAdmin || isGuardian)
                          ? "lab-btn-danger"
                          : "lab-btn-ghost"
                      }
                      disabled={
                        Boolean(busy) || (!isAdmin && !isGuardian) || Boolean(cfg.mintPaused)
                      }
                      onClick={() => void handleTogglePause(true)}
                    >
                      <Lock size={14} /> Emergency Mint Pause
                    </button>
                    <button
                      type="button"
                      className={cfg.mintPaused && isAdmin ? "meta-btn-primary" : "lab-btn-ghost"}
                      disabled={Boolean(busy) || !isAdmin || !cfg.mintPaused}
                      onClick={() => void handleTogglePause(false)}
                    >
                      <Unlock size={14} /> Resume Minting (Admin Only)
                    </button>
                  </div>
                </div>

                <div className="sec-circuit-right">
                  <h3>2-Step Admin Ownership Handover</h3>
                  <p className="lab-sub">
                    Admin proposes a new Squads v4 multisig address; ownership transfers only after
                    the new key signs acceptance.
                  </p>
                  <div className="preset-row" style={{ marginTop: "10px" }}>
                    <input
                      type="text"
                      value={proposedAdminInput}
                      onChange={(e) => setProposedAdminInput(e.target.value)}
                      placeholder="New Squads v4 Multisig pubkey…"
                      className="lab-input"
                      aria-label="Proposed new admin public key"
                      disabled={!isAdmin || Boolean(busy)}
                    />
                    <button
                      type="button"
                      className="lab-btn-primary"
                      disabled={!isAdmin || !proposedAdminInput.trim() || Boolean(busy)}
                      onClick={() => void handleProposeAdmin()}
                    >
                      Propose
                    </button>
                  </div>
                  {gov?.pendingAdmin && (
                    <div className="pending-handover-box" style={{ marginTop: "10px" }}>
                      <span>Pending Admin: {shortPk(gov.pendingAdmin)}</span>
                      {isPendingAdmin && (
                        <button
                          type="button"
                          className="meta-btn-primary"
                          disabled={Boolean(busy)}
                          onClick={() => void handleAcceptAdmin()}
                        >
                          Accept Ownership
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </div>
            </section>

            {/* BALANCED 5 SEPARATED ROLE KEYS GRID */}
            <section className="lab-section" aria-label="5 separated role keys">
              <div className="carousel-band-head">
                <div>
                  <h2>5 Separated Role Keys</h2>
                  <p className="lab-sub">
                    Every operational domain uses a distinct Solana keypair enforced in Rust (
                    <code>ajey_vault_v2</code>).
                  </p>
                </div>
              </div>

              <div className="admin-roles-grid">
                {roleCards.map((r) => (
                  <article key={r.num} className="admin-role-card">
                    <div className="admin-role-head">
                      <h3>
                        {r.num}. {r.title}
                      </h3>
                      <span className="admin-role-tag">{r.badge}</span>
                    </div>
                    <div className="admin-role-pk-bar">
                      <KeyRound size={13} />
                      <code>{r.pubkey}</code>
                      <a
                        href={`https://explorer.solana.com/address/${r.pubkey}?cluster=devnet`}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-explorer-link"
                      >
                        Explorer <ExternalLink size={11} />
                      </a>
                    </div>
                    <p className="admin-role-perm">
                      <strong>Permitted:</strong> {r.permitted}
                    </p>
                    <p className="admin-role-guard">
                      <strong>Rust Guardrail:</strong> {r.guardrail}
                    </p>
                  </article>
                ))}
              </div>
            </section>
          </>
        )}
      </main>
    </div>
  );
}
