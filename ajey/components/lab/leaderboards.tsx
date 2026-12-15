"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Award,
  Check,
  ExternalLink,
  Flame,
  Layers,
  RefreshCw,
  Share2,
  Sparkles,
  Zap,
} from "lucide-react";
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
  creatorTotalEarnedSol?: number;
  pendingCreatorSol?: number;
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
  const [boardTab, setBoardTab] = useState<"performance" | "volume">("performance");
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

  const rankedByPerformance = useMemo(
    () =>
      [...readyBaskets].sort((a, b) => {
        const metricA = perfWindow === "24h" ? a.return24hPct : a.inceptionReturnPct;
        const metricB = perfWindow === "24h" ? b.return24hPct : b.inceptionReturnPct;
        return metricB - metricA || b.cumulativeVaultVolumeUsd - a.cumulativeVaultVolumeUsd;
      }),
    [readyBaskets, perfWindow],
  );

  const rankedByVolume = useMemo(
    () =>
      [...readyBaskets].sort(
        (a, b) =>
          b.cumulativeVaultVolumeUsd - a.cumulativeVaultVolumeUsd ||
          b.tvlUsd - a.tvlUsd,
      ),
    [readyBaskets],
  );

  const activeList = boardTab === "performance" ? rankedByPerformance : rankedByVolume;

  const stats = useMemo(() => {
    const totalVol = readyBaskets.reduce((s, b) => s + b.cumulativeVaultVolumeUsd, 0);
    const totalTvl = readyBaskets.reduce((s, b) => s + b.tvlUsd, 0);
    const totalCreatorFeesUsd = readyBaskets.reduce((s, b) => s + b.creatorTotalEarnedUsd, 0);
    const totalCreatorFeesSol = readyBaskets.reduce(
      (s, b) => s + (b.creatorTotalEarnedSol ?? 0),
      0,
    );
    return { totalVol, totalTvl, totalCreatorFeesUsd, totalCreatorFeesSol };
  }, [readyBaskets]);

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

  return (
    <div className="lab-workspace">
      <div className="lab-header-row">
        <div>
          <h1>
            <Chrome>Top</Chrome> <Neon className="h1-punch">meme indexes</Neon>
          </h1>
          <p className="lab-lead">
            Live Solana meme vaults ranked by CoinGecko ROI, trading volume, and 60% creator fee
            earnings.
          </p>
        </div>
        <button type="button" className="meta-btn-primary" onClick={onOpenCreate}>
          <Sparkles size={15} /> Create &amp; Earn 60%
        </button>
      </div>

      <div className="lb-summary-strip clean-three tabular-nums">
        <div className="safety-kpi">
          <span>Live Meme Vaults</span>
          <strong>{readyBaskets.length}</strong>
          <small>
            {readyBaskets.filter((b) => b.tier === 1).length} Creator ·{" "}
            {readyBaskets.filter((b) => b.tier === 0).length} Flagship
          </small>
        </div>
        <div className="safety-kpi">
          <span>Total Vault Volume</span>
          <strong>{formatCompactUsd(stats.totalVol)}</strong>
          <small>TVL: {formatCompactUsd(stats.totalTvl)}</small>
        </div>
        <div className="safety-kpi">
          <span>Creator Fees Earned (60%)</span>
          <strong className="lab-pos">{stats.totalCreatorFeesSol.toFixed(4)} SOL</strong>
          <small>≈ ${stats.totalCreatorFeesUsd.toFixed(2)} · Claimable in SOL</small>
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

      <section
        className={xray ? "lab-section xray-outline" : "lab-section"}
        aria-label="Meme index rankings"
      >
        <div className="lab-section-bar">
          <div className="lab-segmented" role="tablist" aria-label="Leaderboard ranking mode">
            <button
              type="button"
              role="tab"
              aria-selected={boardTab === "performance"}
              className={boardTab === "performance" ? "active" : ""}
              onClick={() => setBoardTab("performance")}
            >
              <Award size={14} /> Best Performing
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={boardTab === "volume"}
              className={boardTab === "volume" ? "active" : ""}
              onClick={() => setBoardTab("volume")}
            >
              <Flame size={14} /> Highest Volume &amp; Fees
            </button>
          </div>

          <div className="lb-controls-row">
            {boardTab === "performance" && (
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
              </div>
            )}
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
              {activeList.slice(0, 3).map((b, idx) => {
                const metric =
                  perfWindow === "24h" ? b.return24hPct : b.inceptionReturnPct;
                return (
                  <article key={b.address} className={`lb-podium-card rank-${idx + 1}`}>
                    <div className="lb-podium-top">
                      <span className={`lb-rank-medal medal-${idx + 1}`}>#{idx + 1}</span>
                      <span className="lb-vibe-tag">{b.constituents.length} Memes</span>
                      <ReturnBadge pct={metric} />
                    </div>
                    <h3>
                      {b.name} <span className="meta-symbol-pill">${b.symbol}</span>
                    </h3>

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
                        <span>Share Price</span>
                        <strong>${b.navPerShareUsd.toFixed(4)}</strong>
                      </div>
                      <div>
                        <span>Volume</span>
                        <strong>{formatCompactUsd(b.cumulativeVaultVolumeUsd)}</strong>
                      </div>
                      <div>
                        <span>Creator (60%)</span>
                        <strong className="lab-pos">
                          {(b.creatorTotalEarnedSol ?? 0).toFixed(4)} SOL
                        </strong>
                      </div>
                    </div>

                    <div className="lb-card-actions">
                      <button
                        type="button"
                        className="meta-btn-primary"
                        onClick={() => onTradeVault(b.id)}
                      >
                        <Zap size={14} /> Trade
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

            {/* Single Clean Leaderboard Table */}
            <div className="lab-table-wrap">
              <table className="lab-table tabular-nums">
                <thead>
                  <tr>
                    <th>#</th>
                    <th>Index</th>
                    <th className="num">Share Price</th>
                    <th className="num">24h Return</th>
                    <th className="num">Since Launch</th>
                    <th className="num">Vault Volume</th>
                    <th className="num">Creator Earned</th>
                    <th className="num">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {activeList.map((b, idx) => (
                    <tr key={b.address}>
                      <td>
                        <span className="lb-table-rank">#{idx + 1}</span>
                      </td>
                      <td>
                        <strong>{b.name}</strong>{" "}
                        <span className="meta-symbol-pill">${b.symbol}</span>
                        <div className="tok-sub">
                          {b.constituents.length} memes · by{" "}
                          <a
                            href={`https://explorer.solana.com/address/${b.creator}?cluster=devnet`}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-explorer-link"
                          >
                            {shortAddr(b.creator)} <ExternalLink size={10} />
                          </a>
                        </div>
                      </td>
                      <td className="num">${b.navPerShareUsd.toFixed(4)}</td>
                      <td className="num">
                        <ReturnBadge pct={b.return24hPct} />
                      </td>
                      <td className="num">
                        <ReturnBadge pct={b.inceptionReturnPct} />
                      </td>
                      <td className="num">{formatCompactUsd(b.cumulativeVaultVolumeUsd)}</td>
                      <td className="num">
                        <strong className="lab-pos">
                          {(b.creatorTotalEarnedSol ?? 0).toFixed(4)} SOL
                        </strong>
                        <div className="tok-sub">≈ ${b.creatorTotalEarnedUsd.toFixed(2)}</div>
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
                            className="lab-icon-action"
                            onClick={() => shareOnX(b)}
                            title={`Post ${b.symbol} on X`}
                            aria-label={`Post ${b.symbol} on X`}
                          >
                            <Share2 size={13} />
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

        <CoinGeckoAttribution mode="both" />
      </section>
    </div>
  );
}
