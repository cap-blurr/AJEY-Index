"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ArrowRight,
  Award,
  Check,
  ExternalLink,
  Flame,
  Layers,
  RefreshCw,
  Share2,
  Sparkles,
  TrendingUp,
  Zap,
} from "lucide-react";
import { HostBubble } from "@/components/app/hosts";
import { Chrome, Neon } from "@/components/landing/ui";
import {
  ApiXrayInspector,
  CoinGeckoAttribution,
  type XrayTraceItem,
} from "./attribution";
import { formatCompactUsd } from "./basket-state";
import {
  buildVaultSharePermalink,
  buildVaultXShareUrl,
} from "@/lib/starter-indexes";

export type LeaderboardBasket = {
  id: string;
  address: string;
  creator: string;
  tier: number;
  tierLabel: string;
  name: string;
  symbol: string;
  metaTag: string;
  tagline: string;
  vibeBadge: string;
  accent: string;
  mintFeeBps: number;
  streamingFeeBps: number;
  effectiveShareSupply: string;
  pendingFeeShares: string;
  harvestedCreatorFeeShares: string;
  navPerShareUsd: number;
  return24hPct: number;
  inceptionReturnPct: number;
  tvlUsd: number;
  cumulativeVaultVolumeUsd: number;
  weightedDexVolume24hUsd: number;
  creatorTotalEarnedUsd: number;
  protocolTotalEarnedUsd: number;
  initializedVaultAtas?: number;
  vaultReady?: boolean;
  constituents: Array<{
    mint: string;
    mainnetMint: string | null;
    symbol: string;
    name: string;
    imageUrl: string | null;
    priceUsd: number;
    priceChange24hPct: number;
    liquidityUsd: number;
    isToken2022: boolean;
    decimals: number;
  }>;
};

type Props = {
  xray: boolean;
  onTradeVault: (basketAddress: string) => void;
  onRemixVault: (basket: LeaderboardBasket) => void;
  onOpenCreate: () => void;
  onNotify: (msg: string) => void;
};

function shortAddr(addr: string): string {
  if (!addr || addr.length < 10) return addr;
  return `${addr.slice(0, 4)}…${addr.slice(-4)}`;
}

function ReturnBadge({ pct }: { pct: number }) {
  const cls = pct > 0 ? "lab-pos" : pct < 0 ? "lab-neg" : "lab-muted";
  return (
    <span className={`roi-pill tabular-nums ${cls}`}>
      {pct > 0 ? "+" : ""}
      {pct.toFixed(2)}%
    </span>
  );
}

export default function Leaderboards({
  xray,
  onTradeVault,
  onRemixVault,
  onOpenCreate,
  onNotify,
}: Props) {
  const [baskets, setBaskets] = useState<LeaderboardBasket[]>([]);
  const [traces, setTraces] = useState<XrayTraceItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [perfFilter, setPerfFilter] = useState<"creator" | "all">("creator");
  const [perfWindow, setPerfWindow] = useState<"24h" | "inception">("24h");
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const loadBoards = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await fetch("/api/v2/baskets", { cache: "no-store" });
      const json = (await res.json()) as {
        baskets?: LeaderboardBasket[];
        _xray?: XrayTraceItem[];
        error?: string;
      };
      if (!res.ok) throw new Error(json.error || "Unable to load live leaderboards.");
      setBaskets(json.baskets ?? []);
      setTraces(json._xray ?? []);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to load leaderboards.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const t = setTimeout(() => {
      void loadBoards();
    }, 0);
    return () => clearTimeout(t);
  }, [loadBoards]);

  const readyBaskets = useMemo(
    () => baskets.filter((b) => b.vaultReady !== false),
    [baskets],
  );
  const incompleteCount = baskets.length - readyBaskets.length;

  const bestPerformingCreatorIndexes = useMemo(() => {
    const pool =
      perfFilter === "creator"
        ? readyBaskets.filter((b) => b.tier === 1)
        : readyBaskets;
    const list = pool.length > 0 ? pool : readyBaskets;
    return [...list].sort((a, b) => {
      const metricA = perfWindow === "24h" ? a.return24hPct : a.inceptionReturnPct;
      const metricB = perfWindow === "24h" ? b.return24hPct : b.inceptionReturnPct;
      return metricB - metricA || b.cumulativeVaultVolumeUsd - a.cumulativeVaultVolumeUsd;
    });
  }, [readyBaskets, perfFilter, perfWindow]);

  const highestVolumeIndexes = useMemo(
    () =>
      [...readyBaskets].sort(
        (a, b) =>
          b.cumulativeVaultVolumeUsd - a.cumulativeVaultVolumeUsd ||
          b.tvlUsd - a.tvlUsd,
      ),
    [readyBaskets],
  );

  const stats = useMemo(() => {
    const totalVol = readyBaskets.reduce((s, b) => s + b.cumulativeVaultVolumeUsd, 0);
    const totalTvl = readyBaskets.reduce((s, b) => s + b.tvlUsd, 0);
    const totalCreatorFees = readyBaskets.reduce((s, b) => s + b.creatorTotalEarnedUsd, 0);
    const topPerf = bestPerformingCreatorIndexes[0] ?? null;
    return { totalVol, totalTvl, totalCreatorFees, topPerf };
  }, [readyBaskets, bestPerformingCreatorIndexes]);

  function copyShareLink(b: LeaderboardBasket) {
    const link = buildVaultSharePermalink(window.location.origin, b.id);
    void navigator.clipboard.writeText(link);
    setCopiedId(b.address);
    onNotify(`Copied shareable link for ${b.name} ($${b.symbol}).`);
    setTimeout(() => setCopiedId(null), 2200);
  }

  function shareOnX(b: LeaderboardBasket) {
    const permalink = buildVaultSharePermalink(window.location.origin, b.id);
    const url = buildVaultXShareUrl({
      name: b.name,
      symbol: b.symbol,
      constituentCount: b.constituents.length,
      permalink,
    });
    window.open(url, "_blank", "noopener,noreferrer");
  }

  const maxVolume = Math.max(
    1,
    ...highestVolumeIndexes.map((b) => b.cumulativeVaultVolumeUsd),
  );

  return (
    <div className="lab-workspace">
      <div className="lab-hero-row">
        <div>
          <h1>
            <Chrome>Meme index</Chrome> <Neon className="h1-punch">leaderboards</Neon>
          </h1>
          <p className="lab-lead">
            Live rankings of community creator baskets and flagship vaults — scored by CoinGecko
            24h basket return, on-chain volume, and real 60% creator fee revenue.
          </p>
        </div>
        {stats.topPerf && (
          <HostBubble
            line={
              stats.topPerf.return24hPct >= 0
                ? {
                    who: "django",
                    text: `$${stats.topPerf.symbol} leads the board at ${stats.topPerf.return24hPct >= 0 ? "+" : ""}${stats.topPerf.return24hPct.toFixed(2)}% (24h) while its creator stacks 60% of every mint fee.`,
                  }
                : {
                    who: "porky",
                    text: `Red day in the trenches, yet $${stats.topPerf.symbol} held up at ${stats.topPerf.return24hPct.toFixed(2)}% across ${stats.topPerf.constituents.length} memes instead of a -90% solo rug.`,
                  }
            }
          />
        )}
      </div>

      <div className="lb-summary-strip tabular-nums">
        <div className="safety-kpi">
          <span>Active On-Chain Indexes</span>
          <strong>{readyBaskets.length}</strong>
          <small>
            {readyBaskets.filter((b) => b.tier === 1).length} Creator (60/40) ·{" "}
            {readyBaskets.filter((b) => b.tier === 0).length} Flagship
            {incompleteCount > 0 ? ` · ${incompleteCount} pending setup hidden` : ""}
          </small>
        </div>
        <div className="safety-kpi">
          <span>Cumulative Vault Volume</span>
          <strong>{formatCompactUsd(stats.totalVol)}</strong>
          <small>Live TVL: {formatCompactUsd(stats.totalTvl)} on Devnet</small>
        </div>
        <div className="safety-kpi">
          <span>Creator Fees Accrued (60%)</span>
          <strong className="lab-pos">${stats.totalCreatorFees.toFixed(2)}</strong>
          <small>Paid in redeemable vault shares</small>
        </div>
        <div className="safety-kpi lb-launch-kpi">
          <span>Want Your Ticker Here?</span>
          <button type="button" className="meta-btn-primary" onClick={onOpenCreate}>
            <Sparkles size={14} /> Create &amp; Earn 60%
          </button>
          <small>Deploys in 1 wallet signature</small>
        </div>
      </div>

      <ApiXrayInspector
        active={xray}
        traces={traces}
        label="Leaderboards Live Pricing (/onchain/tokens/multi & /simple/token_price)"
      />

      {error && (
        <div className="lab-error" role="alert">
          <span>{error}</span>
          <button type="button" onClick={() => void loadBoards()}>
            Retry
          </button>
        </div>
      )}

      {/* LEADERBOARD 1: BEST PERFORMING CREATOR INDEXES */}
      <section
        className={xray ? "lab-section xray-outline" : "lab-section"}
        aria-label="Best performing creator indexes"
      >
        <div className="lab-section-bar">
          <div>
            <h2>
              <Award size={18} className="inline-head-icon" /> Best Performing Creator Indexes
            </h2>
            <p className="lab-sub">
              Exact fixed-unit basket return computed live from CoinGecko constituent prices and
              on-chain recipe weights.
            </p>
          </div>
          <div className="lb-controls-row">
            <div className="lab-segmented" role="group" aria-label="Index tier filter">
              <button
                type="button"
                className={perfFilter === "creator" ? "active" : ""}
                onClick={() => setPerfFilter("creator")}
              >
                Creator Indexes (60/40)
              </button>
              <button
                type="button"
                className={perfFilter === "all" ? "active" : ""}
                onClick={() => setPerfFilter("all")}
              >
                All Vaults
              </button>
            </div>
            <div className="lab-segmented" role="group" aria-label="Performance window">
              <button
                type="button"
                className={perfWindow === "24h" ? "active" : ""}
                onClick={() => setPerfWindow("24h")}
              >
                24h Return
              </button>
              <button
                type="button"
                className={perfWindow === "inception" ? "active" : ""}
                onClick={() => setPerfWindow("inception")}
              >
                Since Launch
              </button>
              <button
                type="button"
                className="lab-icon-action"
                onClick={() => void loadBoards()}
                aria-label="Refresh leaderboards"
              >
                <RefreshCw size={14} className={loading ? "spin" : ""} />
              </button>
            </div>
          </div>
        </div>

        {loading ? (
          <div className="meta-grid" aria-busy="true">
            {Array.from({ length: 3 }).map((_, i) => (
              <div className="meta-card skeleton-card" key={i} />
            ))}
          </div>
        ) : (
          <>
            {/* Top 3 Podium Cards */}
            <div className="lb-podium-grid">
              {bestPerformingCreatorIndexes.slice(0, 3).map((b, idx) => {
                const metric =
                  perfWindow === "24h" ? b.return24hPct : b.inceptionReturnPct;
                return (
                  <article
                    key={b.address}
                    className={`lb-podium-card rank-${idx + 1}`}
                  >
                    <div className="lb-podium-top">
                      <span className={`lb-rank-medal medal-${idx + 1}`}>
                        #{idx + 1}
                      </span>
                      <span className="lb-vibe-tag">{b.vibeBadge}</span>
                      <ReturnBadge pct={metric} />
                    </div>
                    <h3>
                      {b.name} <span className="meta-symbol-pill">${b.symbol}</span>
                    </h3>
                    <p className="meta-desc">{b.tagline}</p>

                    <div className="starter-token-strip">
                      {b.constituents.slice(0, 5).map((c) => (
                        <span key={c.mint} className="starter-tok-chip">
                          {c.symbol}
                        </span>
                      ))}
                      {b.constituents.length > 5 && (
                        <span className="starter-tok-chip muted">
                          +{b.constituents.length - 5}
                        </span>
                      )}
                    </div>

                    <div className="meta-stats tabular-nums">
                      <div>
                        <span>Share NAV</span>
                        <strong>${b.navPerShareUsd.toFixed(4)}</strong>
                      </div>
                      <div>
                        <span>Creator</span>
                        <strong>{shortAddr(b.creator)}</strong>
                      </div>
                      <div>
                        <span>Creator Earned</span>
                        <strong className="lab-pos">
                          ${b.creatorTotalEarnedUsd.toFixed(2)}
                        </strong>
                      </div>
                    </div>

                    <div className="lb-card-actions">
                      <button
                        type="button"
                        className="meta-btn-primary"
                        onClick={() => onTradeVault(b.id)}
                      >
                        <Zap size={14} /> Zap / Trade
                      </button>
                      <button
                        type="button"
                        className="meta-btn-secondary"
                        onClick={() => onRemixVault(b)}
                      >
                        <Layers size={13} /> Remix
                      </button>
                      <button
                        type="button"
                        className="lab-icon-action"
                        onClick={() => copyShareLink(b)}
                        title="Copy shareable vault link"
                        aria-label={`Copy share link for ${b.name}`}
                      >
                        {copiedId === b.address ? <Check size={14} /> : <Share2 size={14} />}
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>

            {/* Full Performance Table */}
            <div className="lab-table-wrap">
              <table className="lab-table tabular-nums">
                <thead>
                  <tr>
                    <th>Rank</th>
                    <th>Index &amp; Meme Mix</th>
                    <th>Creator</th>
                    <th className="num">Share NAV</th>
                    <th className="num">24h Return</th>
                    <th className="num">Since Launch</th>
                    <th className="num">Creator Fee (60%)</th>
                    <th className="num">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {bestPerformingCreatorIndexes.map((b, idx) => (
                    <tr key={b.address}>
                      <td>
                        <span className="lb-table-rank">#{idx + 1}</span>
                      </td>
                      <td>
                        <div className="tok-cell">
                          <div>
                            <strong>{b.name}</strong>{" "}
                            <span className="meta-symbol-pill">${b.symbol}</span>
                            <div className="tok-sub">
                              {b.constituents
                                .slice(0, 5)
                                .map((c) => c.symbol)
                                .join(" · ")}
                              {b.constituents.length > 5
                                ? ` +${b.constituents.length - 5} more`
                                : ""}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td>
                        <a
                          href={`https://explorer.solana.com/address/${b.creator}?cluster=devnet`}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-explorer-link"
                        >
                          {shortAddr(b.creator)} <ExternalLink size={11} />
                        </a>
                      </td>
                      <td className="num">${b.navPerShareUsd.toFixed(4)}</td>
                      <td className="num">
                        <ReturnBadge pct={b.return24hPct} />
                      </td>
                      <td className="num">
                        <ReturnBadge pct={b.inceptionReturnPct} />
                      </td>
                      <td className="num">
                        <strong className="lab-pos">
                          ${b.creatorTotalEarnedUsd.toFixed(2)}
                        </strong>
                        <div className="tok-sub">
                          {(b.mintFeeBps / 100).toFixed(2)}% fee · 60% split
                        </div>
                      </td>
                      <td className="num">
                        <div className="lb-row-btns">
                          <button
                            type="button"
                            className="row-add-btn"
                            onClick={() => onTradeVault(b.id)}
                          >
                            <Zap size={12} /> Trade
                          </button>
                          <button
                            type="button"
                            className="row-add-btn added"
                            onClick={() => shareOnX(b)}
                          >
                            Post X
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>

      {/* LEADERBOARD 2: HIGHEST VOLUME INDEXES */}
      <section
        className={xray ? "lab-section xray-outline" : "lab-section"}
        aria-label="Highest volume indexes"
      >
        <div className="lab-section-bar">
          <div>
            <h2>
              <Flame size={18} className="inline-head-icon" /> Highest Volume &amp; Fee-Earning
              Indexes
            </h2>
            <p className="lab-sub">
              Ranked by verifiable on-chain share mint, SOL Zap &amp; redemption turnover plus live
              CoinGecko constituent DEX liquidity pulse.
            </p>
          </div>
          <span className="verdict-pill admit">
            <TrendingUp size={12} /> ON-CHAIN FEE ODOMETER
          </span>
        </div>

        <div className="lab-table-wrap">
          <table className="lab-table tabular-nums">
            <thead>
              <tr>
                <th>Rank</th>
                <th>Index</th>
                <th>Tier &amp; Split</th>
                <th>Vault Volume</th>
                <th className="num">Live TVL</th>
                <th className="num">Underlying 24h DEX Vol</th>
                <th className="num">Total Fees Generated</th>
                <th className="num">Action</th>
              </tr>
            </thead>
            <tbody>
              {highestVolumeIndexes.map((b, idx) => {
                const barPct = Math.max(
                  8,
                  Math.round((b.cumulativeVaultVolumeUsd / maxVolume) * 100),
                );
                const totalFees = b.creatorTotalEarnedUsd + b.protocolTotalEarnedUsd;
                return (
                  <tr key={b.address}>
                    <td>
                      <span className="lb-table-rank">#{idx + 1}</span>
                    </td>
                    <td>
                      <strong>{b.name}</strong>{" "}
                      <span className="meta-symbol-pill">${b.symbol}</span>
                      <div className="tok-sub">{b.constituents.length} coins on Solana</div>
                    </td>
                    <td>
                      <span className={b.tier === 1 ? "std-pill t22" : "std-pill spl"}>
                        {b.tier === 1 ? "60% Creator / 40% Proto" : "100% Protocol"}
                      </span>
                    </td>
                    <td>
                      <div className="vol-bar-cell">
                        <strong>{formatCompactUsd(b.cumulativeVaultVolumeUsd)}</strong>
                        <div className="vol-bar-track">
                          <div
                            className="vol-bar-fill"
                            style={{ width: `${barPct}%` }}
                          />
                        </div>
                      </div>
                    </td>
                    <td className="num">{formatCompactUsd(b.tvlUsd)}</td>
                    <td className="num">{formatCompactUsd(b.weightedDexVolume24hUsd)}</td>
                    <td className="num">
                      <strong>${totalFees.toFixed(2)}</strong>
                      <div className="tok-sub">
                        {b.tier === 1
                          ? `$${b.creatorTotalEarnedUsd.toFixed(2)} creator`
                          : "Treasury"}
                      </div>
                    </td>
                    <td className="num">
                      <button
                        type="button"
                        className="row-add-btn"
                        onClick={() => onTradeVault(b.id)}
                      >
                        Trade <ArrowRight size={12} />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <CoinGeckoAttribution mode="both" />
      </section>
    </div>
  );
}
