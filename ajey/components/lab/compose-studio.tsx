"use client";
import { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  Download,
  ExternalLink,
  Play,
  ShieldCheck,
  Sparkles,
  Trash2,
} from "lucide-react";
import { HostBubble } from "@/components/app/hosts";
import { Chrome, Neon } from "@/components/landing/ui";
import {
  ApiXrayInspector,
  CoinGeckoAttribution,
  type XrayTraceItem,
} from "./attribution";
import {
  computeDraftTelemetry,
  formatCompactUsd,
  formatTokenPrice,
  MIN_BASKET_CONSTITUENTS,
  type BasketDraft,
  type SleeveAsset,
} from "./basket-state";
import type { BacktestSummary } from "@/lib/coingecko/discovery";
import type { WeightingRule } from "@/lib/coingecko/risk-engine";

type Props = {
  draft: BasketDraft;
  xray: boolean;
  onChangeDraft: (updater: (prev: BasketDraft) => BasketDraft) => void;
  onLoadCult20: (openComposerAfter?: boolean) => Promise<void>;
  onOpenVaults: () => void;
  onBackToDiscover: () => void;
  onNotify: (msg: string) => void;
};

function BacktestChart({ summary }: { summary: BacktestSummary }) {
  const pts = summary.points;
  if (pts.length < 2) return null;

  const allValues = pts.flatMap((p) =>
    [p.basketNav, p.singleCoinMedianNav, p.benchmarkNav].filter(
      (v): v is number => v !== null && Number.isFinite(v),
    ),
  );
  const lo = Math.min(...allValues) * 0.96;
  const hi = Math.max(...allValues) * 1.04;
  const span = hi - lo || 1;
  const W = 760;
  const H = 220;
  const padX = 16;
  const padY = 18;

  const toPath = (pick: (p: (typeof pts)[number]) => number | null) =>
    pts
      .map((p, i) => {
        const v = pick(p);
        if (v === null) return "";
        const x = padX + (i / (pts.length - 1)) * (W - padX * 2);
        const y = H - padY - ((v - lo) / span) * (H - padY * 2);
        return `${i === 0 ? "M" : "L"}${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .filter(Boolean)
      .join(" ");

  const basketPath = toPath((p) => p.basketNav);
  const medianPath = toPath((p) => p.singleCoinMedianNav);
  const solPath = toPath((p) => p.benchmarkNav);
  const base100Y = H - padY - ((100 - lo) / span) * (H - padY * 2);

  return (
    <div className="bt-chart-box">
      <div className="bt-legend">
        <span className="leg-basket">
          <i /> Basket Net NAV ($100 base, after k)
        </span>
        <span className="leg-median">
          <i /> Single-Coin Median
        </span>
        <span className="leg-sol">
          <i /> SOL Benchmark
        </span>
      </div>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="bt-svg"
        role="img"
        aria-label="Historical basket backtest vs single coin median and SOL"
      >
        <line
          x1={padX}
          x2={W - padX}
          y1={base100Y}
          y2={base100Y}
          stroke="rgba(255,244,251,0.16)"
          strokeDasharray="4 4"
        />
        {solPath && (
          <path
            d={solPath}
            fill="none"
            stroke="rgba(185,140,255,0.65)"
            strokeWidth="1.6"
            strokeDasharray="3 3"
          />
        )}
        <path
          d={medianPath}
          fill="none"
          stroke="var(--bear)"
          strokeWidth="1.8"
          strokeDasharray="6 4"
        />
        <path d={basketPath} fill="none" stroke="var(--aqua)" strokeWidth="2.6" />
      </svg>
      <div className="bt-axis">
        <span>{pts[0]?.date}</span>
        <span>Base = $100.00 · Fixed units · Survivorship-inclusive pool OHLCV</span>
        <span>{pts[pts.length - 1]?.date}</span>
      </div>
    </div>
  );
}

export default function ComposeStudio({
  draft,
  xray,
  onChangeDraft,
  onLoadCult20,
  onOpenVaults,
  onBackToDiscover,
  onNotify,
}: Props) {
  const telemetry = computeDraftTelemetry(draft);
  const [days, setDays] = useState<30 | 90 | 180>(90);
  const [btLoading, setBtLoading] = useState(false);
  const [btError, setBtError] = useState("");
  const [btSummary, setBtSummary] = useState<BacktestSummary | null>(null);
  const [btTraces, setBtTraces] = useState<XrayTraceItem[]>([]);
  const [showLegQuotes, setShowLegQuotes] = useState(false);
  const [allocUsd, setAllocUsd] = useState("1000");

  const runBacktest = useCallback(
    async (horizon: 30 | 90 | 180) => {
      if (!draft.items.length) return;
      setBtLoading(true);
      setBtError("");
      try {
        const res = await fetch("/api/cg/backtest", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            constituents: draft.items.map((i) => ({
              mint: i.mint,
              symbol: i.symbol,
              mcap: i.marketCapUsd > 0 ? i.marketCapUsd : Math.max(1, i.liquidityUsd * 4),
              primaryPoolAddress: i.primaryPoolAddress,
            })),
            rule: draft.rule,
            maxCap: draft.maxCapPct / 100,
            sleeve:
              draft.sleevePct > 0
                ? { asset: draft.sleeveAsset, pct: draft.sleevePct }
                : undefined,
            days: horizon,
            annualStreamingFeeBps: draft.streamingFeeBps,
            zapEachWayFeeBps: telemetry.allInUserEntryBps,
          }),
        });
        const json = await res.json();
        if (!res.ok) throw new Error(json.error || "Backtest failed.");
        setBtSummary(json.summary);
        setBtTraces(json._xray ?? []);
      } catch (e) {
        setBtError(e instanceof Error ? e.message : "Backtest failed.");
      } finally {
        setBtLoading(false);
      }
    },
    [
      draft.items,
      draft.maxCapPct,
      draft.rule,
      draft.sleeveAsset,
      draft.sleevePct,
      draft.streamingFeeBps,
      telemetry.allInUserEntryBps,
    ],
  );

  useEffect(() => {
    const t = setTimeout(() => {
      if (draft.items.length >= 2) {
        void runBacktest(days);
      } else {
        setBtSummary(null);
      }
    }, 0);
    return () => clearTimeout(t);
    // Re-run automatically when horizon, rule, sleeve, or constituent count changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [days, draft.rule, draft.maxCapPct, draft.sleeveAsset, draft.sleevePct, draft.items.length]);

  function exportRecipeJson() {
    const payload = {
      schema: "ajey-vault-v2-recipe",
      createdAt: new Date().toISOString(),
      name: draft.name,
      ticker: draft.ticker,
      metaTag: draft.metaTag,
      tier: "CreatorStatic",
      rule: draft.rule,
      maxCapPct: draft.maxCapPct,
      defensiveSleeve:
        draft.sleevePct > 0 ? { asset: draft.sleeveAsset, weightPct: draft.sleevePct } : null,
      fees: {
        zapFeeBps: 50,
        zapSplit: "20 bps protocol + 30 bps host (unsplit)",
        basketMintRedeemBps: draft.mintFeeBps,
        streamingAnnualBps: draft.streamingFeeBps,
        creatorBasketSharePct: 60,
        protocolBasketSharePct: 40,
      },
      safety: {
        atomicAccountsNormal: telemetry.atomicNormal.totalAccounts,
        atomicAccountsRebalance: telemetry.atomicRebalance.totalAccounts,
        fitsSingleSolanaTx: telemetry.atomicNormal.fitsAtomicTx,
        effectiveN: telemetry.effectiveCount,
        depthDerivedMaxTvlUsd: telemetry.capacityCapUsd,
        bottleneck: telemetry.bottleneck,
      },
      constituents: draft.items.map((item) => ({
        mint: item.mint,
        symbol: item.symbol,
        standard: item.standard,
        decimals: item.decimals,
        targetWeightPct: Number(((telemetry.weightsByMint[item.mint] ?? 0) * 100).toFixed(4)),
        referencePriceUsd: item.priceUsd,
        baseUnitsPerDollarShare:
          item.priceUsd > 0
            ? Math.round(
                (((telemetry.weightsByMint[item.mint] ?? 0) * 1) / item.priceUsd) *
                  Math.pow(10, item.decimals),
              )
            : 0,
      })),
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${draft.ticker.toLowerCase() || "basket"}-v2-recipe.json`;
    a.click();
    URL.revokeObjectURL(url);
    onNotify("Exported v2 vault recipe JSON.");
  }

  if (draft.items.length === 0) {
    return (
      <div className="lab-workspace">
        <h1>
          <Chrome>Compose</Chrome> <Neon className="h1-punch">&amp; backtest</Neon>
        </h1>
        <div className="lab-empty-hero">
          <p>
            Your basket recipe is empty. Auto-bunch a surging narrative from Discover &amp; Metas
            or load the 20-coin CULT20 flagship to inspect real pool OHLCV backtests and v2 vault
            parameters.
          </p>
          <div className="lab-empty-actions">
            <button type="button" className="meta-btn-primary" onClick={() => void onLoadCult20(false)}>
              <Sparkles size={15} /> Load CULT20 Flagship
            </button>
            <button type="button" className="meta-btn-secondary" onClick={onBackToDiscover}>
              Browse Live Metas <ArrowRight size={15} />
            </button>
          </div>
        </div>
      </div>
    );
  }

  const parsedAlloc = Number(allocUsd) > 0 ? Number(allocUsd) : 1000;

  return (
    <div className="lab-workspace">
      <div className="lab-hero-row">
        <div>
          <h1>
            <Chrome>Compose</Chrome> <Neon className="h1-punch">&amp; backtest</Neon>
          </h1>
          <p className="lab-lead">
            Tune weighting rules, add a tokenized RWA shock-absorber sleeve, verify Solana&apos;s
            64-account atomic mint limit, and backtest against real CoinGecko pool history.
          </p>
        </div>
        {telemetry.bottleneck && (
          <HostBubble
            line={
              telemetry.capacityCapUsd < 200_000
                ? {
                    who: "porky",
                    text: `${telemetry.bottleneck.symbol} caps safe vault TVL at ${formatCompactUsd(telemetry.capacityCapUsd)} on a 2% pool-depth budget. Trim or drop thin legs to scale.`,
                  }
                : {
                    who: "django",
                    text: `Eff N = ${telemetry.effectiveCount.toFixed(1)} across ${draft.items.length} names and ${telemetry.atomicNormal.totalAccounts}/64 accounts. Built to run.`,
                  }
            }
          />
        )}
      </div>

      <div className="compose-workbench">
        {/* LEFT COLUMN: RECIPE & CREATOR ECONOMICS */}
        <section className="lab-section compose-left" aria-label="Basket recipe configuration">
          <h2>Recipe &amp; Fee Rules</h2>

          <div className="compose-fields-row">
            <label className="lab-field">
              <span>Index Name</span>
              <input
                type="text"
                maxLength={32}
                value={draft.name}
                onChange={(e) =>
                  onChangeDraft((d) => ({ ...d, name: e.target.value }))
                }
              />
            </label>
            <label className="lab-field short">
              <span>Ticker</span>
              <input
                type="text"
                maxLength={8}
                value={draft.ticker}
                onChange={(e) =>
                  onChangeDraft((d) => ({
                    ...d,
                    ticker: e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ""),
                  }))
                }
              />
            </label>
          </div>

          <div className="lab-control-block">
            <span className="lab-label">Weighting Rule</span>
            <div className="lab-segmented full" role="group" aria-label="Weighting rule">
              {(
                [
                  ["sqrt_mcap_capped", `Capped √MCap (${draft.maxCapPct}%)`],
                  ["equal", "Equal Weight"],
                  ["mcap", "Market Cap"],
                ] as [WeightingRule, string][]
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  className={draft.rule === key ? "active" : ""}
                  onClick={() => onChangeDraft((d) => ({ ...d, rule: key }))}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="lab-control-block">
            <div className="lab-slider-head">
              <span className="lab-label">Non-Meme Shock-Absorber Sleeve</span>
              <strong>
                {draft.sleevePct}% {draft.sleevePct > 0 ? draft.sleeveAsset : "(Pure Meme)"}
              </strong>
            </div>
            <input
              type="range"
              min={0}
              max={40}
              step={5}
              value={draft.sleevePct}
              onChange={(e) =>
                onChangeDraft((d) => ({ ...d, sleevePct: Number(e.target.value) }))
              }
              className="lab-range"
              aria-label="Shock absorber sleeve percentage"
            />
            <div className="lab-segmented" role="group" aria-label="Sleeve asset">
              {(
                [
                  ["GLDx", "GLDx (Gold)"],
                  ["SGOVx", "SGOVx (T-Bills)"],
                  ["SPYx", "SPYx (S&P 500)"],
                  ["SOL", "SOL"],
                ] as [SleeveAsset, string][]
              ).map(([asset, label]) => (
                <button
                  key={asset}
                  type="button"
                  className={draft.sleeveAsset === asset ? "active" : ""}
                  onClick={() =>
                    onChangeDraft((d) => ({
                      ...d,
                      sleeveAsset: asset,
                      sleevePct: d.sleevePct === 0 ? 20 : d.sleevePct,
                    }))
                  }
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="lab-control-block">
            <div className="lab-slider-head">
              <span className="lab-label">Creator Basket Fee (60% You / 40% Protocol)</span>
              <strong>{(draft.mintFeeBps / 100).toFixed(2)}% each way</strong>
            </div>
            <input
              type="range"
              min={10}
              max={50}
              step={5}
              value={draft.mintFeeBps}
              onChange={(e) =>
                onChangeDraft((d) => ({ ...d, mintFeeBps: Number(e.target.value) }))
              }
              className="lab-range"
              aria-label="Creator basket fee bps"
            />
            <div className="fee-split-summary">
              <span>
                User Zap all-in: <b>{(telemetry.allInUserEntryBps / 100).toFixed(2)}%</b>
              </span>
              <span>
                Creator earns: <b>{(telemetry.creatorMintTakeBps / 100).toFixed(2)}%</b>
              </span>
              <span>
                Protocol + Host: <b>{(telemetry.protocolMintTakeBps / 100).toFixed(2)}%</b>
              </span>
            </div>
          </div>

          <div className="lab-control-block">
            <div className="lab-slider-head">
              <span className="lab-label">Annual Streaming Fee (Recipe Multiplier k)</span>
              <strong>
                {(draft.streamingFeeBps / 100).toFixed(2)}%/yr → 1yr k ={" "}
                {telemetry.k365Days.k.toFixed(4)}
              </strong>
            </div>
            <input
              type="range"
              min={25}
              max={500}
              step={25}
              value={draft.streamingFeeBps}
              onChange={(e) =>
                onChangeDraft((d) => ({ ...d, streamingFeeBps: Number(e.target.value) }))
              }
              className="lab-range"
              aria-label="Annual streaming fee bps"
            />
          </div>

          {/* CONSTITUENT LIST */}
          <div className="compose-constituents-head">
            <h3>Constituents ({draft.items.length} / 20)</h3>
            <button type="button" className="text-link-btn" onClick={onBackToDiscover}>
              + Add more from Discover
            </button>
          </div>
          <div className="lab-table-wrap compact">
            <table className="lab-table">
              <thead>
                <tr>
                  <th>Asset</th>
                  <th>Std</th>
                  <th className="num">Weight</th>
                  <th className="num">Pool Depth</th>
                  <th>Gate</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {draft.sleevePct > 0 && (
                  <tr className="sleeve-row">
                    <td>
                      <strong>{draft.sleeveAsset}</strong>{" "}
                      <span className="tok-name">Defensive Sleeve</span>
                    </td>
                    <td>
                      <span className="std-pill spl">SPL</span>
                    </td>
                    <td className="num">
                      <strong>{draft.sleevePct.toFixed(1)}%</strong>
                    </td>
                    <td className="num">Institutional</td>
                    <td>
                      <span className="verdict-pill admit">
                        <ShieldCheck size={12} /> SLEEVE
                      </span>
                    </td>
                    <td />
                  </tr>
                )}
                {draft.items.map((item) => {
                  const w = (telemetry.weightsByMint[item.mint] ?? 0) * 100;
                  return (
                    <tr key={item.mint}>
                      <td>
                        <strong>{item.symbol}</strong>{" "}
                        <span className="tok-name">{formatTokenPrice(item.priceUsd)}</span>
                      </td>
                      <td>
                        <span
                          className={
                            item.standard === "token-2022" ? "std-pill t22" : "std-pill spl"
                          }
                        >
                          {item.standard === "token-2022" ? "T22" : "SPL"}
                        </span>
                      </td>
                      <td className="num">{w.toFixed(2)}%</td>
                      <td className="num">{formatCompactUsd(item.liquidityUsd)}</td>
                      <td>
                        <span className={`verdict-pill ${item.verdict.toLowerCase()}`}>
                          {item.verdict}
                        </span>
                      </td>
                      <td className="num">
                        <button
                          type="button"
                          className="row-del-btn"
                          onClick={() =>
                            onChangeDraft((d) => ({
                              ...d,
                              items: d.items.filter((x) => x.mint !== item.mint),
                            }))
                          }
                          aria-label={`Remove ${item.symbol}`}
                        >
                          <Trash2 size={13} />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>

        {/* RIGHT COLUMN: SAFETY TELEMETRY + REAL OHLCV BACKTEST + EXECUTION */}
        <section
          className={xray ? "lab-section compose-right xray-outline" : "lab-section compose-right"}
          aria-label="Safety telemetry and historical backtest"
        >
          <div className="safety-strip">
            <div className="safety-kpi">
              <span>64-Account Atomic Mint</span>
              <strong className={telemetry.atomicNormal.fitsAtomicTx ? "lab-pos" : "lab-neg"}>
                {telemetry.atomicNormal.totalAccounts} / 64 accts
              </strong>
              <small>
                Rebalance w/ SOL: {telemetry.atomicRebalance.totalAccounts}/64 (
                {telemetry.splCount} SPL · {telemetry.token2022Count} T22)
              </small>
            </div>
            <div className="safety-kpi">
              <span>Effective N</span>
              <strong className={telemetry.meetsMinEffectiveN ? "lab-pos" : "lab-warn"}>
                {telemetry.effectiveCount.toFixed(2)}
              </strong>
              <small>
                {telemetry.meetsMinimumCount && telemetry.meetsMinEffectiveN
                  ? "Passes ≥5 coins & Eff N ≥ 4"
                  : `Minimum ${MIN_BASKET_CONSTITUENTS} coins & Eff N ≥ 4`}
              </small>
            </div>
            <div className="safety-kpi">
              <span>2% Pool-Depth Max TVL</span>
              <strong>{formatCompactUsd(telemetry.capacityCapUsd)}</strong>
              <small>
                {telemetry.bottleneck
                  ? `Capped by ${telemetry.bottleneck.symbol}`
                  : "No liquidity bottleneck"}
              </small>
            </div>
          </div>

          <div className="lab-section-bar">
            <div>
              <h2>Historical Pool OHLCV Backtest</h2>
              <p className="lab-sub">
                Fixed units from inception, net of daily k-multiplier decay, vs. single-coin median.
              </p>
            </div>
            <div className="lab-segmented" role="group" aria-label="Backtest window">
              {([30, 90, 180] as const).map((h) => (
                <button
                  key={h}
                  type="button"
                  className={days === h ? "active" : ""}
                  onClick={() => setDays(h)}
                >
                  {h}D
                </button>
              ))}
              <button
                type="button"
                className="lab-icon-action"
                onClick={() => void runBacktest(days)}
                disabled={btLoading}
                title="Re-run backtest"
                aria-label="Re-run backtest"
              >
                <Play size={13} />
              </button>
            </div>
          </div>

          <ApiXrayInspector
            active={xray}
            traces={btTraces}
            label="Historical Backtester (/pools/{pool}/ohlcv/day)"
          />

          {btError ? (
            <div className="lab-error" role="alert">
              <span>{btError}</span>
              <button type="button" onClick={() => void runBacktest(days)}>
                Retry
              </button>
            </div>
          ) : btLoading ? (
            <div className="bt-skeleton" aria-busy="true" />
          ) : btSummary ? (
            <>
              <BacktestChart summary={btSummary} />
              <div className="bt-metrics-grid">
                <div>
                  <span>Basket Net Return ({btSummary.daysObserved}d)</span>
                  <strong className={btSummary.basketReturnPct >= 0 ? "lab-pos" : "lab-neg"}>
                    {btSummary.basketReturnPct >= 0 ? "+" : ""}
                    {btSummary.basketReturnPct.toFixed(1)}%
                  </strong>
                </div>
                <div>
                  <span>Single-Coin Median</span>
                  <strong
                    className={btSummary.singleCoinMedianReturnPct >= 0 ? "lab-pos" : "lab-neg"}
                  >
                    {btSummary.singleCoinMedianReturnPct >= 0 ? "+" : ""}
                    {btSummary.singleCoinMedianReturnPct.toFixed(1)}%
                  </strong>
                </div>
                <div>
                  <span>Vol Reduction vs Single</span>
                  <strong className="lab-pos">
                    {btSummary.volReductionPct >= 0 ? "−" : "+"}
                    {Math.abs(btSummary.volReductionPct).toFixed(1)}%
                  </strong>
                </div>
                <div>
                  <span>Basket Ann. Vol</span>
                  <strong>{btSummary.annualizedVolPct.toFixed(1)}%</strong>
                </div>
                <div>
                  <span>Basket Max Drawdown</span>
                  <strong className="lab-neg">−{btSummary.maxDrawdownPct.toFixed(1)}%</strong>
                </div>
                <div>
                  <span>Single Median Drawdown</span>
                  <strong className="lab-neg">
                    −{btSummary.singleCoinMedianMaxDrawdownPct.toFixed(1)}%
                  </strong>
                </div>
              </div>
            </>
          ) : (
            <div className="lab-empty">
              <p>Add at least 2 liquid Solana tokens to run a multi-asset pool OHLCV backtest.</p>
            </div>
          )}

          {(!telemetry.meetsMinimumCount ||
            !telemetry.meetsMinEffectiveN ||
            !telemetry.atomicNormal.fitsAtomicTx ||
            telemetry.rejectedCount > 0) && (
            <div className="compose-gate-warning" role="status">
              <AlertTriangle size={15} />
              <span>
                On-chain vault creation requires 5–20 tokens, Effective N ≥ 4.0, ≤64 transaction
                accounts, and 0 active mint/freeze authorities.
              </span>
            </div>
          )}

          <div className="compose-cta-bar">
            <button
              type="button"
              className="meta-btn-primary"
              onClick={onOpenVaults}
              disabled={!telemetry.atomicNormal.fitsAtomicTx || telemetry.rejectedCount > 0}
            >
              Stage for Vault &amp; Trade Desk <ArrowRight size={15} />
            </button>
            <button
              type="button"
              className="meta-btn-secondary"
              onClick={() => setShowLegQuotes((v) => !v)}
            >
              {showLegQuotes ? "Hide Jupiter Swap Legs" : "Preview Mainnet Jupiter Legs"}
            </button>
            <button type="button" className="meta-btn-secondary" onClick={exportRecipeJson}>
              <Download size={14} /> Recipe JSON
            </button>
          </div>

          {showLegQuotes && (
            <div className="leg-preview-box">
              <div className="leg-preview-head">
                <span>Non-Custodial Leg Allocation Preview (USDC → Constituent on Jupiter)</span>
                <label className="leg-alloc-input">
                  <span>Order $</span>
                  <input
                    type="number"
                    min={10}
                    max={100000}
                    value={allocUsd}
                    onChange={(e) => setAllocUsd(e.target.value)}
                  />
                </label>
              </div>
              <div className="leg-grid">
                {draft.items.map((item) => {
                  const weight = telemetry.weightsByMint[item.mint] ?? 0;
                  const legDollars = parsedAlloc * weight;
                  return (
                    <a
                      key={item.mint}
                      href={`https://jup.ag/swap/USDC-${item.mint}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="leg-pill"
                    >
                      <strong>{item.symbol}</strong>
                      <span>${legDollars.toFixed(2)}</span>
                      <ExternalLink size={12} />
                    </a>
                  );
                })}
              </div>
            </div>
          )}

          <CoinGeckoAttribution mode="both" />
        </section>
      </div>
    </div>
  );
}
