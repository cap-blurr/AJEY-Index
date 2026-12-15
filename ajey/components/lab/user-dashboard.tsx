"use client";

import { Buffer } from "buffer";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowRight,
  Bot,
  Cat,
  Check,
  Clock,
  Coins,
  Copy,
  Crown,
  Dog,
  ExternalLink,
  Flame,
  RefreshCw,
  Sparkles,
  TrendingDown,
  TrendingUp,
  Wallet,
  Wrench,
  X,
  Zap,
} from "lucide-react";
import { Transaction } from "@solana/web3.js";
import { Chrome, Neon } from "@/components/landing/ui";
import { formatCompactUsd } from "./basket-state";
import {
  makeBrowserRpcConnection,
  signSendAndConfirmHttp,
  type SignableTx,
  type WalletActivityEntry,
} from "@/lib/solana/tx-executor";
import { SHARE_SCALE } from "@/lib/solana/vault-v2";
import { formatSolanaTxError } from "@/lib/solana/wallet-connector";
import { buildVaultSharePermalink } from "@/lib/starter-indexes";

type DashboardConstituent = {
  mint: string;
  symbol: string;
  imageUrl?: string | null;
  priceChange24hPct?: number;
};

type DashboardBasket = {
  id: string;
  address: string;
  creator: string;
  tier: number;
  name: string;
  symbol: string;
  accent?: string;
  navPerShareUsd: number;
  return24hPct: number;
  tvlUsd: number;
  cumulativeVaultVolumeUsd: number;
  pendingFeeShares: string;
  pendingCreatorSol: number;
  harvestedCreatorSol: number;
  creatorTotalEarnedSol: number;
  creatorTotalEarnedUsd: number;
  userShareBalance: string;
  vaultReady?: boolean;
  initializedVaultAtas?: number;
  constituents: DashboardConstituent[];
};

type Props = {
  address: string;
  solBalance: number | null;
  activity: WalletActivityEntry[];
  onConnectWallet: () => void;
  signTransaction: <T extends SignableTx>(tx: T) => Promise<T>;
  onRefreshSol: () => Promise<void>;
  onOpenZap: (id: string, mode?: "buy" | "sell") => void;
  onOpenDiscover: () => void;
  onOpenCreate: () => void;
  onNotify: (msg: string) => void;
};

function DashEmblem({ id, symbol, accent }: { id: string; symbol: string; accent?: string }) {
  const hay = `${id} ${symbol}`.toLowerCase();
  const color =
    accent || (hay.includes("cat") ? "#ff2e88" : hay.includes("dog") ? "#ff8a3d" : "#00e5ff");
  const icon = hay.includes("cult") ? (
    <Crown size={19} />
  ) : hay.includes("dog") || hay.includes("paw") ? (
    <Dog size={19} />
  ) : hay.includes("cat") ? (
    <Cat size={19} />
  ) : hay.includes("ai") || hay.includes("bot") || hay.includes("slop") ? (
    <Bot size={19} />
  ) : hay.includes("trench") ? (
    <Flame size={19} />
  ) : (
    <Zap size={19} />
  );

  return (
    <span
      className="carousel-emblem"
      style={{
        color,
        borderColor: `${color}55`,
        background: `radial-gradient(circle at 30% 30%, ${color}33, rgba(13,4,32,0.9))`,
      }}
      aria-hidden="true"
    >
      {icon}
    </span>
  );
}

function fmtShares(raw: string): string {
  const n = Number(BigInt(raw || "0")) / Number(SHARE_SCALE);
  return n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 4 });
}

export default function UserDashboard({
  address,
  solBalance,
  activity,
  onConnectWallet,
  signTransaction,
  onRefreshSol,
  onOpenZap,
  onOpenDiscover,
  onOpenCreate,
  onNotify,
}: Props) {
  const [baskets, setBaskets] = useState<DashboardBasket[]>([]);
  const [solPriceUsd, setSolPriceUsd] = useState(155);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [lastTx, setLastTx] = useState<{ sig: string; label: string } | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const submittingRef = useRef(false);

  const loadPortfolio = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const qs = address ? `?owner=${encodeURIComponent(address)}` : "";
      const res = await fetch(`/api/v2/baskets${qs}`, { cache: "no-store" });
      const json = (await res.json()) as {
        baskets?: DashboardBasket[];
        solPriceUsd?: number;
        error?: string;
      };
      if (!res.ok) throw new Error(json.error || "Unable to load portfolio.");
      setBaskets(json.baskets ?? []);
      if (json.solPriceUsd && json.solPriceUsd > 1) setSolPriceUsd(json.solPriceUsd);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to load portfolio.");
    } finally {
      setLoading(false);
    }
  }, [address]);

  useEffect(() => {
    const t = setTimeout(() => void loadPortfolio(), 0);
    return () => clearTimeout(t);
  }, [loadPortfolio]);

  const heldPositions = useMemo(
    () => baskets.filter((b) => BigInt(b.userShareBalance || "0") > 0n),
    [baskets],
  );

  const createdVaults = useMemo(
    () => (address ? baskets.filter((b) => b.creator === address) : []),
    [baskets, address],
  );

  const portfolioStats = useMemo(() => {
    let totalUsd = 0;
    let totalPrevUsd = 0;
    for (const b of heldPositions) {
      const shares = Number(BigInt(b.userShareBalance || "0")) / Number(SHARE_SCALE);
      const val = shares * b.navPerShareUsd;
      totalUsd += val;
      const denom = Math.max(0.05, 1 + (b.return24hPct ?? 0) / 100);
      totalPrevUsd += val / denom;
    }
    const deltaUsd = totalUsd - totalPrevUsd;
    const deltaPct = totalPrevUsd > 0 ? (deltaUsd / totalPrevUsd) * 100 : 0;
    const totalSol = totalUsd / Math.max(solPriceUsd, 1);

    let claimableSol = 0;
    let lifetimeSol = 0;
    let totalCreatorTvl = 0;
    for (const c of createdVaults) {
      claimableSol += c.pendingCreatorSol ?? 0;
      lifetimeSol += c.creatorTotalEarnedSol ?? 0;
      totalCreatorTvl += c.tvlUsd ?? 0;
    }

    return {
      totalUsd,
      totalSol,
      deltaUsd,
      deltaPct,
      claimableSol,
      lifetimeSol,
      totalCreatorTvl,
    };
  }, [heldPositions, createdVaults, solPriceUsd]);

  function cancelBusy() {
    abortRef.current?.abort();
    abortRef.current = null;
    setBusy("");
    submittingRef.current = false;
  }

  async function handleClaimCreatorSol(vault: DashboardBasket) {
    if (submittingRef.current) return;
    if (!address) return onConnectWallet();

    submittingRef.current = true;
    abortRef.current?.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    setError("");
    setBusy(`Preparing SOL fee claim for $${vault.symbol}…`);
    try {
      const prepRes = await fetch("/api/devnet/v2-claim-creator-sol", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          phase: "prepare",
          basketPda: vault.address,
          creator: address,
        }),
      });
      const prepJson = (await prepRes.json()) as {
        ok?: boolean;
        transactionBase64?: string;
        lastValidBlockHeight?: number;
        creatorSol?: number;
        error?: string;
      };
      if (!prepRes.ok || !prepJson.transactionBase64 || !prepJson.lastValidBlockHeight) {
        throw new Error(prepJson.error || "Unable to prepare SOL fee claim.");
      }

      const connection = makeBrowserRpcConnection();
      const tx = Transaction.from(Buffer.from(prepJson.transactionBase64, "base64"));
      const solStr = (prepJson.creatorSol ?? 0).toFixed(4);
      const label = `Claim +${solStr} SOL Creator Fees ($${vault.symbol})`;

      const sig = await signSendAndConfirmHttp({
        connection,
        tx,
        lastValidBlockHeight: prepJson.lastValidBlockHeight,
        signTransaction,
        walletAddress: address,
        label,
        basketAddress: vault.address,
        signal: ctrl.signal,
        onStatus: (s) => setBusy(`Claim SOL: ${s}`),
      });

      await fetch("/api/devnet/v2-claim-creator-sol", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          phase: "settle",
          basketPda: vault.address,
          claimSignature: sig,
        }),
      }).catch(() => {});

      setLastTx({ sig, label });
      onNotify(`Claimed +${solStr} SOL in creator fees from $${vault.symbol}!`);
      await Promise.all([loadPortfolio(), onRefreshSol()]);
    } catch (e) {
      setError(formatSolanaTxError(e));
    } finally {
      abortRef.current = null;
      setBusy("");
      submittingRef.current = false;
    }
  }

  async function handleCompleteSetup(vault: DashboardBasket) {
    if (submittingRef.current) return;
    submittingRef.current = true;
    setError("");
    setBusy(`Completing token account setup for $${vault.symbol} (0 popups)…`);
    try {
      const res = await fetch("/api/devnet/v2-finalize-vault", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ basketPda: vault.address }),
      });
      const json = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !json.ok) {
        throw new Error(json.error || "Unable to finalize vault setup.");
      }
      onNotify(`$${vault.symbol} is now 100% ready for public SOL Zaps!`);
      await loadPortfolio();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Vault setup failed.");
    } finally {
      setBusy("");
      submittingRef.current = false;
    }
  }

  return (
    <div className="lab-workspace dashboard-workspace">
      <div className="lab-header-row">
        <div>
          <h1>
            <Chrome>Your</Chrome> <Neon className="h1-punch">dashboard</Neon>
          </h1>
          <p className="lab-lead">
            Track live index investments, sell back to SOL anytime, and claim your 60% creator fees
            directly in SOL.
          </p>
        </div>
        <div className="lab-header-actions">
          {address && solBalance !== null && (
            <span className="dash-sol-chip tabular-nums">
              <Wallet size={13} /> {solBalance.toFixed(4)} SOL
            </span>
          )}
          <button
            type="button"
            className="lab-btn-ghost"
            onClick={() => {
              void loadPortfolio();
              void onRefreshSol();
            }}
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
            {lastTx.label} —{" "}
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

      {!address ? (
        <section className="lab-section dash-connect-gate">
          <div className="dash-connect-icon" aria-hidden="true">
            <Wallet size={28} />
          </div>
          <h2>Connect Your Solana Wallet</h2>
          <p className="lab-sub">
            Connect Phantom, Solflare, Backpack, or OKX to track your active meme index holdings,
            real-time 24h P&amp;L, and claimable SOL creator fees.
          </p>
          <button type="button" className="meta-btn-primary dash-connect-btn" onClick={onConnectWallet}>
            <Wallet size={15} /> Connect Wallet
          </button>
        </section>
      ) : (
        <>
          {/* 4-CARD HERO PORTFOLIO KPI STRIP */}
          <section className="dash-kpi-grid tabular-nums" aria-label="Portfolio summary">
            <div className="dash-kpi-card highlight">
              <span>Index Portfolio Value</span>
              <strong>${portfolioStats.totalUsd.toFixed(2)}</strong>
              <small>
                ≈ {portfolioStats.totalSol.toFixed(4)} SOL across {heldPositions.length}{" "}
                {heldPositions.length === 1 ? "index" : "indexes"}
              </small>
            </div>

            <div className="dash-kpi-card">
              <span>24h Portfolio Move</span>
              <strong
                className={
                  portfolioStats.deltaPct > 0
                    ? "lab-pos"
                    : portfolioStats.deltaPct < 0
                      ? "lab-neg"
                      : ""
                }
              >
                {portfolioStats.deltaPct > 0 ? "+" : ""}
                {portfolioStats.deltaPct.toFixed(2)}%
              </strong>
              <small>
                {portfolioStats.deltaUsd >= 0 ? "+" : "-"}$
                {Math.abs(portfolioStats.deltaUsd).toFixed(2)} over 24h
              </small>
            </div>

            <div className="dash-kpi-card fee-ready">
              <span>Claimable Creator Fees</span>
              <strong className="lab-pos">{portfolioStats.claimableSol.toFixed(4)} SOL</strong>
              <small>
                ≈ ${(portfolioStats.claimableSol * solPriceUsd).toFixed(2)} ready in SOL reserve
              </small>
            </div>

            <div className="dash-kpi-card">
              <span>Lifetime Creator Fees</span>
              <strong>{portfolioStats.lifetimeSol.toFixed(4)} SOL</strong>
              <small>
                {createdVaults.length} launched{" "}
                {createdVaults.length === 1 ? "index" : "indexes"} ·{" "}
                {formatCompactUsd(portfolioStats.totalCreatorTvl)} TVL
              </small>
            </div>
          </section>

          {/* SECTION 1: ACTIVE INDEX INVESTMENTS */}
          <section className="lab-section dash-section" aria-label="Your index investments">
            <div className="carousel-band-head wrap">
              <div>
                <h2>Your Index Investments</h2>
                <p className="lab-sub">
                  Live CoinGecko-priced positions — add more with SOL or sell straight back to SOL
                  net of fees.
                </p>
              </div>
              <button type="button" className="meta-btn-secondary" onClick={onOpenDiscover}>
                Explore Indexes <ArrowRight size={14} />
              </button>
            </div>

            {loading && baskets.length === 0 ? (
              <div className="market-loading">Loading your index holdings…</div>
            ) : heldPositions.length === 0 ? (
              <div className="dash-empty-box">
                <p>You don&apos;t hold any meme index shares yet.</p>
                <button type="button" className="meta-btn-primary" onClick={onOpenDiscover}>
                  <Zap size={14} /> Zap Your First Meme Index
                </button>
              </div>
            ) : (
              <div className="vault-browse-grid discover-styled">
                {heldPositions.map((b) => {
                  const shares = Number(BigInt(b.userShareBalance || "0")) / Number(SHARE_SCALE);
                  const valueUsd = shares * b.navPerShareUsd;
                  const valueSol = valueUsd / Math.max(solPriceUsd, 1);
                  const ret = b.return24hPct ?? 0;
                  return (
                    <article
                      key={b.address}
                      className="carousel-index-card vault-directory-card owned"
                    >
                      <div className="carousel-card-head">
                        <div className="carousel-card-id">
                          <DashEmblem id={b.id} symbol={b.symbol} accent={b.accent} />
                          <div className="carousel-card-titles">
                            <h3>{b.name}</h3>
                            <div className="carousel-card-sub tabular-nums">
                              <span className="meta-symbol-pill">${b.symbol}</span>
                              <span>{b.constituents.length} memes</span>
                              <span>${b.navPerShareUsd.toFixed(4)}</span>
                            </div>
                          </div>
                        </div>
                        <span
                          className={
                            ret >= 0 ? "carousel-change-pill pos" : "carousel-change-pill neg"
                          }
                        >
                          {ret >= 0 ? <TrendingUp size={12} /> : <TrendingDown size={12} />}
                          {ret >= 0 ? "+" : ""}
                          {ret.toFixed(2)}%
                        </span>
                      </div>

                      <div className="dash-position-metrics tabular-nums">
                        <div>
                          <span>Shares Held</span>
                          <strong>{fmtShares(b.userShareBalance)}</strong>
                        </div>
                        <div>
                          <span>Live Value</span>
                          <strong>${valueUsd.toFixed(2)}</strong>
                        </div>
                        <div>
                          <span>Est. SOL Exit</span>
                          <strong className="lab-pos">{valueSol.toFixed(4)} SOL</strong>
                        </div>
                      </div>

                      <div className="carousel-meme-list tabular-nums">
                        {b.constituents.map((c) => {
                          const chg = c.priceChange24hPct ?? null;
                          return (
                            <div key={c.mint} className="carousel-meme-row">
                              <span className="carousel-meme-left">
                                {c.imageUrl ? (
                                  // eslint-disable-next-line @next/next/no-img-element
                                  <img
                                    src={c.imageUrl}
                                    alt=""
                                    className="carousel-meme-avatar"
                                    loading="lazy"
                                  />
                                ) : (
                                  <span className="carousel-meme-dot">
                                    {c.symbol.replace(/^\$/, "").slice(0, 2).toUpperCase()}
                                  </span>
                                )}
                                <strong>{c.symbol}</strong>
                              </span>
                              <span
                                className={
                                  chg === null
                                    ? "lab-muted"
                                    : chg >= 0
                                      ? "lab-pos"
                                      : "lab-neg"
                                }
                              >
                                {chg === null
                                  ? "Live"
                                  : `${chg >= 0 ? "+" : ""}${chg.toFixed(1)}%`}
                              </span>
                            </div>
                          );
                        })}
                      </div>

                      <div className="carousel-card-actions">
                        <button
                          type="button"
                          className="meta-btn-primary"
                          onClick={() => onOpenZap(b.id, "buy")}
                        >
                          <Zap size={14} /> Zap More
                        </button>
                        <button
                          type="button"
                          className="meta-btn-secondary"
                          onClick={() => onOpenZap(b.id, "sell")}
                        >
                          <Flame size={14} /> Sell for SOL
                        </button>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </section>

          {/* SECTION 2: CREATED INDEXES & SOL CREATOR FEE CLAIMS */}
          <section className="lab-section dash-section" aria-label="Your created indexes and SOL fees">
            <div className="carousel-band-head wrap">
              <div>
                <h2>Your Created Indexes &amp; SOL Fees</h2>
                <p className="lab-sub">
                  Earn 60% of every trade fee paid directly in SOL — claim whenever your indexes
                  generate volume.
                </p>
              </div>
              <button type="button" className="meta-btn-primary" onClick={onOpenCreate}>
                <Sparkles size={14} /> Launch New Index
              </button>
            </div>

            {createdVaults.length === 0 ? (
              <div className="dash-empty-box">
                <p>You haven&apos;t launched your own Solana meme index from this wallet yet.</p>
                <button type="button" className="meta-btn-secondary" onClick={onOpenCreate}>
                  Spin &amp; Launch Your First Index <ArrowRight size={14} />
                </button>
              </div>
            ) : (
              <div className="dash-creator-list tabular-nums">
                {createdVaults.map((v) => {
                  const hasPending = BigInt(v.pendingFeeShares || "0") > 0n;
                  const ready = v.vaultReady !== false;
                  return (
                    <article key={v.address} className="dash-creator-row">
                      <div className="dash-creator-id">
                        <DashEmblem id={v.id} symbol={v.symbol} accent={v.accent} />
                        <div>
                          <div className="dash-creator-title-line">
                            <h3>{v.name}</h3>
                            <span className="meta-symbol-pill">${v.symbol}</span>
                            {!ready && (
                              <span className="verdict-pill watch">Setup Incomplete</span>
                            )}
                          </div>
                          <div className="dash-creator-meta">
                            <span>{v.constituents.length} memes</span>
                            <span>·</span>
                            <span>TVL {formatCompactUsd(v.tvlUsd)}</span>
                            <span>·</span>
                            <span>Vol {formatCompactUsd(v.cumulativeVaultVolumeUsd)}</span>
                          </div>
                        </div>
                      </div>

                      <div className="dash-creator-fees">
                        <div>
                          <span>Claimable Now</span>
                          <strong className={hasPending ? "lab-pos" : "lab-muted"}>
                            {(v.pendingCreatorSol ?? 0).toFixed(4)} SOL
                          </strong>
                        </div>
                        <div>
                          <span>Total Earned</span>
                          <strong>{(v.creatorTotalEarnedSol ?? 0).toFixed(4)} SOL</strong>
                        </div>
                      </div>

                      <div className="dash-creator-actions">
                        {!ready ? (
                          <button
                            type="button"
                            className="meta-btn-primary"
                            disabled={Boolean(busy)}
                            onClick={() => void handleCompleteSetup(v)}
                          >
                            <Wrench size={14} /> Complete Setup
                          </button>
                        ) : (
                          <button
                            type="button"
                            className={hasPending ? "meta-btn-primary" : "lab-btn-ghost"}
                            disabled={Boolean(busy) || !hasPending}
                            onClick={() => void handleClaimCreatorSol(v)}
                          >
                            <Coins size={14} />{" "}
                            {hasPending
                              ? `Claim ${(v.pendingCreatorSol ?? 0).toFixed(4)} SOL`
                              : "No Fees Yet"}
                          </button>
                        )}
                        <button
                          type="button"
                          className="lab-btn-ghost compact"
                          onClick={() => {
                            const link = buildVaultSharePermalink(window.location.origin, v.id);
                            void navigator.clipboard.writeText(link);
                            setCopiedId(v.address);
                            onNotify(`Copied Zap link for $${v.symbol}.`);
                            setTimeout(() => setCopiedId(null), 2000);
                          }}
                        >
                          {copiedId === v.address ? <Check size={13} /> : <Copy size={13} />}
                          {copiedId === v.address ? "Copied" : "Share"}
                        </button>
                        <button
                          type="button"
                          className="lab-btn-ghost compact"
                          onClick={() => onOpenZap(v.id, "buy")}
                        >
                          Zap <ArrowRight size={13} />
                        </button>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </section>

          {/* SECTION 3: RECENT DEVNET TRANSACTIONS */}
          <section className="lab-section dash-section" aria-label="Recent wallet transactions">
            <div className="carousel-band-head">
              <div>
                <h2>Recent Devnet Activity</h2>
                <p className="lab-sub">
                  Verified on-chain transactions signed by {address.slice(0, 6)}…{address.slice(-4)}.
                </p>
              </div>
            </div>

            {activity.length === 0 ? (
              <p className="lab-muted">
                No Devnet transactions recorded in this session yet — Zap or launch an index to see
                live Explorer receipts here.
              </p>
            ) : (
              <div className="dash-activity-list tabular-nums">
                {activity.slice(0, 10).map((item) => (
                  <a
                    key={item.signature}
                    href={`https://explorer.solana.com/tx/${item.signature}?cluster=devnet`}
                    target="_blank"
                    rel="noreferrer"
                    className="dash-activity-row"
                  >
                    <span className="dash-activity-left">
                      <Clock size={14} />
                      <strong>{item.label}</strong>
                      {item.status === "failed" && (
                        <span className="wallet-activity-failed">FAILED</span>
                      )}
                    </span>
                    <span className="dash-activity-right">
                      {item.signature.slice(0, 8)}…{item.signature.slice(-6)}{" "}
                      <ExternalLink size={12} />
                    </span>
                  </a>
                ))}
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}
