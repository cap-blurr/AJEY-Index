"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  Award,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Dices,
  Download,
  ExternalLink,
  RefreshCw,
  RotateCw,
  Share2,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  X,
  Zap,
} from "lucide-react";
import {
  AddressLookupTableAccount,
  ComputeBudgetProgram,
  PublicKey,
} from "@solana/web3.js";
import { Chrome, Neon } from "@/components/landing/ui";
import {
  makeBrowserRpcConnection,
  signSendAndConfirmHttp,
  type SignableTx,
} from "@/lib/solana/tx-executor";
import {
  ApiXrayInspector,
  CoinGeckoAttribution,
  type XrayTraceItem,
} from "./attribution";
import {
  cleanDraftSymbol,
  computeDraftTelemetry,
  computeSingleSpinRotation,
  formatCompactUsd,
  MAX_BASKET_CONSTITUENTS,
  MIN_BASKET_CONSTITUENTS,
  RECOMMENDED_DEFAULTS,
  type BasketDraft,
  type BasketDraftItem,
} from "./basket-state";
import {
  recomputeBacktestView,
  type BacktestSummary,
  type RecomputedBacktestView,
} from "@/lib/coingecko/discovery";
import type { RiskVerdict, WeightingRule } from "@/lib/coingecko/risk-engine";
import type { TokenStandard } from "@/lib/coingecko/solana-mints";
import {
  MEME_NAME_SPINNER_POOL,
  STARTER_MEME_INDEXES,
  buildVaultSharePermalink,
  buildVaultXShareUrl,
  normalizeIndexName,
  suggestTickerFromName,
  type StarterIndexPack,
} from "@/lib/starter-indexes";
import {
  SHARE_SCALE,
  TIER_CREATOR_STATIC,
  buildCreateBasketIx,
  finalizeUnsignedTx,
  finalizeVersionedTx,
  type V2TestMintMeta,
} from "@/lib/solana/vault-v2";
import { formatSolanaTxError } from "@/lib/solana/wallet-connector";

type HorizonDays = 7 | 30 | 90 | 180 | 365;

type Props = {
  draft: BasketDraft;
  xray: boolean;
  address: string;
  onConnectWallet: () => void;
  signTransaction: <T extends SignableTx>(tx: T) => Promise<T>;
  onChangeDraft: (updater: (prev: BasketDraft) => BasketDraft) => void;
  onLoadCult20: (openComposerAfter?: boolean) => Promise<void>;
  onLoadStarterPack: (pack: StarterIndexPack, openComposerAfter?: boolean) => Promise<void>;
  onOpenVaults: (focusBasketAddress?: string) => void;
  onOpenLeaderboards: () => void;
  onBackToDiscover: () => void;
  onNotify: (msg: string) => void;
};

type LaunchedVaultReceipt = {
  basketPda: string;
  shareMint: string;
  name: string;
  symbol: string;
  constituentCount: number;
  signature: string;
};

function formatSignedPct(val: number, digits = 1): string {
  const clean = Number.isFinite(val) ? val : 0;
  return `${clean >= 0 ? "+" : ""}${clean.toFixed(digits)}%`;
}

function polarToCartesian(cx: number, cy: number, r: number, angleDeg: number) {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  return {
    x: cx + r * Math.cos(rad),
    y: cy + r * Math.sin(rad),
  };
}

function buildSlicePath(
  cx: number,
  cy: number,
  rOuter: number,
  rInner: number,
  startAngle: number,
  endAngle: number,
): string {
  const p1 = polarToCartesian(cx, cy, rOuter, endAngle);
  const p2 = polarToCartesian(cx, cy, rOuter, startAngle);
  const p3 = polarToCartesian(cx, cy, rInner, startAngle);
  const p4 = polarToCartesian(cx, cy, rInner, endAngle);
  const largeArc = endAngle - startAngle <= 180 ? "0" : "1";
  return [
    `M ${p1.x.toFixed(2)} ${p1.y.toFixed(2)}`,
    `A ${rOuter} ${rOuter} 0 ${largeArc} 0 ${p2.x.toFixed(2)} ${p2.y.toFixed(2)}`,
    `L ${p3.x.toFixed(2)} ${p3.y.toFixed(2)}`,
    `A ${rInner} ${rInner} 0 ${largeArc} 1 ${p4.x.toFixed(2)} ${p4.y.toFixed(2)}`,
    "Z",
  ].join(" ");
}

function MemeRouletteWheel({
  pool,
  selectedMints,
  rotationDeg,
  spinning,
  highlightedMint,
  lastLandedSymbol,
  onSpinOne,
  onToggleToken,
}: {
  pool: BasketDraftItem[];
  selectedMints: Set<string>;
  rotationDeg: number;
  spinning: boolean;
  highlightedMint: string | null;
  lastLandedSymbol: string | null;
  onSpinOne: () => void;
  onToggleToken: (item: BasketDraftItem) => void;
}) {
  const wheelCoins = pool.slice(0, 20);
  const count = Math.max(wheelCoins.length, 1);
  const step = 360 / count;
  const cx = 170;
  const cy = 170;
  const rOuter = 154;
  const rInner = 54;
  const remainingUnselected = wheelCoins.filter(
    (c) => !selectedMints.has(c.mint) && c.verdict !== "REJECT",
  ).length;
  const spinDisabled =
    spinning ||
    wheelCoins.length === 0 ||
    remainingUnselected === 0 ||
    selectedMints.size >= MAX_BASKET_CONSTITUENTS;

  return (
    <div className="meme-wheel-panel">
      <div className="meme-wheel-stage">
        <div className="meme-wheel-pointer" aria-hidden="true" />
        <svg
          viewBox="0 0 340 340"
          className="meme-wheel-svg"
          role="img"
          aria-label="Interactive Solana Meme Roulette Wheel"
        >
          <circle
            cx={cx}
            cy={cy}
            r={162}
            fill="#120429"
            stroke="rgba(255, 46, 136, 0.55)"
            strokeWidth="3"
          />
          <g
            style={{
              transformOrigin: `${cx}px ${cy}px`,
              transform: `rotate(${rotationDeg}deg)`,
              transition: spinning
                ? "transform 1.45s cubic-bezier(0.12, 0.92, 0.2, 1)"
                : "transform 0.2s ease-out",
            }}
          >
            {wheelCoins.map((coin, idx) => {
              const start = idx * step;
              const end = (idx + 1) * step;
              const mid = start + step / 2;
              const isSelected = selectedMints.has(coin.mint);
              const isHighlight = highlightedMint === coin.mint;
              const labelPos = polarToCartesian(cx, cy, 110, mid);
              const fill = isHighlight
                ? "rgba(0, 229, 255, 0.52)"
                : isSelected
                  ? idx % 2 === 0
                    ? "rgba(255, 46, 136, 0.36)"
                    : "rgba(0, 229, 255, 0.28)"
                  : idx % 2 === 0
                    ? "#1c093d"
                    : "#15062f";
              const stroke = isHighlight
                ? "#00e5ff"
                : isSelected
                  ? "rgba(0, 229, 255, 0.72)"
                  : "rgba(185, 140, 255, 0.2)";

              return (
                <g
                  key={coin.mint}
                  className="meme-wheel-slice"
                  onClick={() => onToggleToken(coin)}
                >
                  <path
                    d={buildSlicePath(cx, cy, rOuter, rInner, start, end)}
                    fill={fill}
                    stroke={stroke}
                    strokeWidth={isHighlight ? "2.4" : isSelected ? "1.6" : "1"}
                  />
                  <text
                    x={labelPos.x}
                    y={labelPos.y}
                    fill={isHighlight || isSelected ? "#ffffff" : "rgba(255, 244, 251, 0.74)"}
                    fontSize={count > 14 ? "9.5" : "11"}
                    fontWeight={isHighlight || isSelected ? "800" : "600"}
                    textAnchor="middle"
                    dominantBaseline="middle"
                    transform={`rotate(${mid - 90}, ${labelPos.x.toFixed(1)}, ${labelPos.y.toFixed(1)})`}
                  >
                    {coin.symbol.replace(/^\$/, "").slice(0, 6)}
                  </text>
                </g>
              );
            })}
          </g>
        </svg>

        <button
          type="button"
          className={spinning ? "meme-wheel-hub spinning" : "meme-wheel-hub"}
          onClick={onSpinOne}
          disabled={spinDisabled}
          aria-label="Spin wheel to randomly land on 1 meme"
        >
          <RotateCw size={18} className={spinning ? "spin" : ""} />
          <span>{spinning ? "SPINNING" : "SPIN"}</span>
        </button>
      </div>

      <div className="meme-wheel-actions">
        <button
          type="button"
          className="meta-btn-primary"
          onClick={onSpinOne}
          disabled={spinDisabled}
        >
          <Sparkles size={15} />{" "}
          {spinning
            ? "Spinning Wheel…"
            : remainingUnselected === 0
              ? "All 20 Memes Added"
              : "Spin Wheel (+1 Meme)"}
        </button>
        {lastLandedSymbol && !spinning && (
          <div className="wheel-landed-pill" role="status">
            <Check size={13} /> Landed on <strong>${lastLandedSymbol.replace(/^\$/, "")}</strong>
          </div>
        )}
      </div>
    </div>
  );
}

function BacktestRoiChart({
  view,
  showOutlierCurves,
  showSolCurve,
}: {
  view: RecomputedBacktestView;
  showOutlierCurves: boolean;
  showSolCurve: boolean;
}) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const pts = view.points;
  if (pts.length < 2) return null;

  const seriesValues: number[] = [0];
  for (const p of pts) {
    seriesValues.push(p.indexRoiPct, p.medianRoiPct);
    if (showSolCurve && p.benchmarkRoiPct !== null) {
      seriesValues.push(p.benchmarkRoiPct);
    }
    if (showOutlierCurves) {
      if (p.bestCoinRoiPct !== null) seriesValues.push(p.bestCoinRoiPct);
      if (p.worstCoinRoiPct !== null) seriesValues.push(p.worstCoinRoiPct);
    }
  }

  const rawMin = Math.min(...seriesValues);
  const rawMax = Math.max(...seriesValues);
  const padRange = Math.max(8, (rawMax - rawMin) * 0.1);
  const minY = Math.floor((rawMin - padRange) / 5) * 5;
  const maxY = Math.ceil((rawMax + padRange) / 5) * 5;
  const spanY = Math.max(10, maxY - minY);

  const W = 860;
  const H = 290;
  const padLeft = 64;
  const padRight = 20;
  const padTop = 18;
  const padBottom = 34;
  const plotW = W - padLeft - padRight;
  const plotH = H - padTop - padBottom;

  const xFor = (i: number) => padLeft + (i / (pts.length - 1)) * plotW;
  const yFor = (val: number) => padTop + (1 - (val - minY) / spanY) * plotH;

  const buildPath = (pick: (p: (typeof pts)[number]) => number | null) =>
    pts
      .map((p, i) => {
        const v = pick(p);
        if (v === null || !Number.isFinite(v)) return "";
        return `${i === 0 ? "M" : "L"}${xFor(i).toFixed(1)},${yFor(v).toFixed(1)}`;
      })
      .filter(Boolean)
      .join(" ");

  const buildAreaPath = (pick: (p: (typeof pts)[number]) => number) => {
    const line = buildPath(pick);
    const zeroY = Math.min(padTop + plotH, Math.max(padTop, yFor(0)));
    return `${line} L${xFor(pts.length - 1).toFixed(1)},${zeroY.toFixed(1)} L${xFor(0).toFixed(1)},${zeroY.toFixed(1)} Z`;
  };

  const yTicks = [0, 0.25, 0.5, 0.75, 1].map((t) =>
    Math.round(minY + t * spanY),
  );
  if (!yTicks.includes(0) && minY < 0 && maxY > 0) {
    yTicks.push(0);
    yTicks.sort((a, b) => a - b);
  }

  const xTickIndices = Array.from(
    new Set([
      0,
      Math.floor((pts.length - 1) * 0.33),
      Math.floor((pts.length - 1) * 0.66),
      pts.length - 1,
    ]),
  );

  const activeIdx = hoverIdx !== null && pts[hoverIdx] ? hoverIdx : pts.length - 1;
  const activePt = pts[activeIdx];
  const dollarFrom1k = Math.max(0, 1000 * (1 + activePt.indexRoiPct / 100));

  return (
    <div className="roi-chart-card">
      {/* Live Hover / Latest Point Readout Strip */}
      <div className="roi-hover-readout tabular-nums">
        <span className="roi-readout-date">{activePt.date}</span>
        <span className="roi-readout-item idx">
          <i /> Weighted Index: <strong>{formatSignedPct(activePt.indexRoiPct)}</strong>{" "}
          <small>(${dollarFrom1k.toFixed(0)} on $1k)</small>
        </span>
        <span className="roi-readout-item med">
          <i /> Coin Median: <strong>{formatSignedPct(activePt.medianRoiPct)}</strong>
        </span>
        {showSolCurve && activePt.benchmarkRoiPct !== null && (
          <span className="roi-readout-item sol">
            <i /> SOL: <strong>{formatSignedPct(activePt.benchmarkRoiPct)}</strong>
          </span>
        )}
        {showOutlierCurves && view.bestCoin && activePt.bestCoinRoiPct !== null && (
          <span className="roi-readout-item best">
            <i /> Best ({view.bestCoin.symbol}):{" "}
            <strong>{formatSignedPct(activePt.bestCoinRoiPct)}</strong>
          </span>
        )}
        {showOutlierCurves && view.worstCoin && activePt.worstCoinRoiPct !== null && (
          <span className="roi-readout-item worst">
            <i /> Worst ({view.worstCoin.symbol}):{" "}
            <strong>{formatSignedPct(activePt.worstCoinRoiPct)}</strong>
          </span>
        )}
      </div>

      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="roi-svg"
        role="img"
        aria-label="CoinGecko historical percentage ROI comparison chart"
        onMouseMove={(e) => {
          const rect = e.currentTarget.getBoundingClientRect();
          const relX = ((e.clientX - rect.left) / Math.max(1, rect.width)) * W;
          const clamped = Math.max(padLeft, Math.min(padLeft + plotW, relX));
          const ratio = (clamped - padLeft) / plotW;
          setHoverIdx(Math.round(ratio * (pts.length - 1)));
        }}
        onMouseLeave={() => setHoverIdx(null)}
      >
        <defs>
          <linearGradient id="ajeyIndexArea" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#00e5ff" stopOpacity="0.24" />
            <stop offset="100%" stopColor="#00e5ff" stopOpacity="0.01" />
          </linearGradient>
        </defs>

        {/* Horizontal Y-Axis Gridlines + % ROI Tick Labels */}
        {yTicks.map((tick) => {
          const y = yFor(tick);
          const isZero = tick === 0;
          return (
            <g key={tick}>
              <line
                x1={padLeft}
                x2={W - padRight}
                y1={y}
                y2={y}
                stroke={
                  isZero
                    ? "rgba(255, 244, 251, 0.36)"
                    : "rgba(185, 140, 255, 0.14)"
                }
                strokeWidth={isZero ? "1.3" : "1"}
                strokeDasharray={isZero ? "5 4" : undefined}
              />
              <text
                x={padLeft - 10}
                y={y + 4}
                textAnchor="end"
                fill={isZero ? "#fff4fb" : "rgba(255, 244, 251, 0.65)"}
                fontSize="11.5"
                fontWeight={isZero ? "700" : "500"}
              >
                {tick > 0 ? `+${tick}%` : `${tick}%`}
              </text>
            </g>
          );
        })}

        {/* X-Axis Date Labels */}
        {xTickIndices.map((idx) => (
          <text
            key={idx}
            x={xFor(idx)}
            y={H - 8}
            textAnchor={
              idx === 0 ? "start" : idx === pts.length - 1 ? "end" : "middle"
            }
            fill="rgba(255, 244, 251, 0.62)"
            fontSize="11"
          >
            {pts[idx]?.date}
          </text>
        ))}

        {/* Optional Best / Worst Coin Outlier Lines */}
        {showOutlierCurves && (
          <>
            <path
              d={buildPath((p) => p.bestCoinRoiPct)}
              fill="none"
              stroke="rgba(25, 210, 124, 0.72)"
              strokeWidth="1.5"
              strokeDasharray="3 3"
            />
            <path
              d={buildPath((p) => p.worstCoinRoiPct)}
              fill="none"
              stroke="rgba(255, 59, 92, 0.72)"
              strokeWidth="1.5"
              strokeDasharray="3 3"
            />
          </>
        )}

        {/* Optional SOL Benchmark Line */}
        {showSolCurve && (
          <path
            d={buildPath((p) => p.benchmarkRoiPct)}
            fill="none"
            stroke="rgba(185, 140, 255, 0.78)"
            strokeWidth="1.7"
            strokeDasharray="4 3"
          />
        )}

        {/* Single-Coin Median Line */}
        <path
          d={buildPath((p) => p.medianRoiPct)}
          fill="none"
          stroke="#ff8a3d"
          strokeWidth="2"
          strokeDasharray="6 4"
        />

        {/* Weighted Index Area + Primary Neon Line */}
        <path d={buildAreaPath((p) => p.indexRoiPct)} fill="url(#ajeyIndexArea)" />
        <path
          d={buildPath((p) => p.indexRoiPct)}
          fill="none"
          stroke="#00e5ff"
          strokeWidth="2.8"
        />

        {/* Hover Crosshair + Active Dots */}
        {hoverIdx !== null && (
          <line
            x1={xFor(activeIdx)}
            x2={xFor(activeIdx)}
            y1={padTop}
            y2={padTop + plotH}
            stroke="rgba(255, 244, 251, 0.35)"
            strokeDasharray="3 3"
          />
        )}
        <circle
          cx={xFor(activeIdx)}
          cy={yFor(activePt.indexRoiPct)}
          r="4.5"
          fill="#00e5ff"
          stroke="#0d0420"
          strokeWidth="2"
        />
        <circle
          cx={xFor(activeIdx)}
          cy={yFor(activePt.medianRoiPct)}
          r="3.8"
          fill="#ff8a3d"
          stroke="#0d0420"
          strokeWidth="1.5"
        />
      </svg>
    </div>
  );
}

export default function ComposeStudio({
  draft,
  xray,
  address,
  onConnectWallet,
  signTransaction,
  onChangeDraft,
  onLoadCult20,
  onLoadStarterPack,
  onOpenVaults,
  onOpenLeaderboards,
  onBackToDiscover,
  onNotify,
}: Props) {
  // Force pure meme draft (0% RWA sleeve) so backtest matches on-chain Devnet vault 1:1
  const cleanDraft = useMemo<BasketDraft>(
    () => (draft.sleevePct !== 0 ? { ...draft, sleevePct: 0 } : draft),
    [draft],
  );
  const telemetry = useMemo(() => computeDraftTelemetry(cleanDraft), [cleanDraft]);

  const [memePool, setMemePool] = useState<BasketDraftItem[]>([]);
  const [poolLoading, setPoolLoading] = useState(true);
  const [wheelRotation, setWheelRotation] = useState(0);
  const [wheelSpinning, setWheelSpinning] = useState(false);
  const [highlightedMint, setHighlightedMint] = useState<string | null>(null);
  const [lastLandedSymbol, setLastLandedSymbol] = useState<string | null>(null);

  const [days, setDays] = useState<HorizonDays>(90);
  const [includeBestCoin, setIncludeBestCoin] = useState(true);
  const [includeWorstCoin, setIncludeWorstCoin] = useState(true);
  const [showOutlierCurves, setShowOutlierCurves] = useState(true);
  const [showSolCurve, setShowSolCurve] = useState(true);
  const [showAllCoinsBreakdown, setShowAllCoinsBreakdown] = useState(false);

  const [btLoading, setBtLoading] = useState(false);
  const [btError, setBtError] = useState("");
  const [btSummary, setBtSummary] = useState<BacktestSummary | null>(null);
  const [btTraces, setBtTraces] = useState<XrayTraceItem[]>([]);

  const [showCustomize, setShowCustomize] = useState(false);
  const [existingIndexNames, setExistingIndexNames] = useState<string[]>([]);
  const [lastSpunTicker, setLastSpunTicker] = useState<string | null>(null);
  const [customNameEdited, setCustomNameEdited] = useState(false);
  const [deployBusy, setDeployBusy] = useState("");
  const [deployError, setDeployError] = useState("");
  const [launchedReceipt, setLaunchedReceipt] = useState<LaunchedVaultReceipt | null>(null);
  const [copiedKind, setCopiedKind] = useState<"link" | null>(null);

  const submittingRef = useRef(false);
  const abortRef = useRef<AbortController | null>(null);
  const pendingDraftIdRef = useRef<{ sig: string; basketId: bigint } | null>(null);
  const launchCardRef = useRef<HTMLElement | null>(null);

  // Load existing on-chain index names to enforce unique index names
  useEffect(() => {
    let cancelled = false;
    async function loadExistingNames() {
      try {
        const res = await fetch("/api/v2/baskets", { cache: "no-store" });
        const json = (await res.json()) as { baskets?: Array<{ name?: string }> };
        if (cancelled || !res.ok) return;
        const names = (json.baskets ?? [])
          .map((b) => normalizeIndexName(String(b.name ?? "")))
          .filter(Boolean);
        setExistingIndexNames(Array.from(new Set(names)));
      } catch {
        // non-fatal; server re-checks at launch time
      }
    }
    void loadExistingNames();
    return () => {
      cancelled = true;
    };
  }, []);

  // Load 20 verified CoinGecko Solana memes for the Spin Wheel & Quick-Pick grid
  useEffect(() => {
    let cancelled = false;
    async function fetchMemePool() {
      setPoolLoading(true);
      try {
        const res = await fetch("/api/cg/cult20-audit");
        const json = await res.json();
        if (!res.ok || cancelled) return;
        const loaded: BasketDraftItem[] = (json.constituents ?? []).map(
          (c: Record<string, unknown>) => ({
            mint: String(c.mint),
            symbol: String(c.symbol),
            name: String(c.name),
            imageUrl: typeof c.imageUrl === "string" ? c.imageUrl : null,
            standard: (c.standard as TokenStandard) ?? "spl",
            decimals: typeof c.decimals === "number" ? c.decimals : 6,
            priceUsd: Number(c.livePriceUsd ?? c.referencePrice ?? 0),
            priceChange24hPct:
              c.priceChange24hPct != null && Number.isFinite(Number(c.priceChange24hPct))
                ? Number(c.priceChange24hPct)
                : null,
            marketCapUsd: Number(c.marketCapUsd ?? 1),
            liquidityUsd: Number(c.liquidityUsd ?? 25_000),
            volume24hUsd: Number(c.volume24hUsd ?? 0),
            primaryPoolAddress:
              typeof c.primaryPoolAddress === "string" ? c.primaryPoolAddress : undefined,
            gtScore: c.gtScore != null ? Number(c.gtScore) : null,
            lpAdjustedTop10Pct:
              c.lpAdjustedTop10Pct != null ? Number(c.lpAdjustedTop10Pct) : null,
            holderChange7dPct:
              c.holderChange7dPct != null ? Number(c.holderChange7dPct) : null,
            holderConviction:
              (c.holderConviction as BasketDraftItem["holderConviction"]) ?? null,
            lpRugAlert: Boolean(c.lpRugAlert),
            verdict:
              ((c.risk as { verdict?: RiskVerdict } | undefined)?.verdict ?? "ADMIT"),
          }),
        );
        if (!cancelled) {
          setMemePool(loaded);
        }
      } catch {
        // fallback to draft items if offline
      } finally {
        if (!cancelled) setPoolLoading(false);
      }
    }
    void fetchMemePool();
    return () => {
      cancelled = true;
    };
  }, []);

  // Merge memePool with any extra Discover tokens already in draft
  const mergedPool = useMemo(() => {
    const byMint = new Map<string, BasketDraftItem>();
    for (const item of memePool) byMint.set(item.mint, item);
    for (const item of cleanDraft.items) {
      const existing = byMint.get(item.mint);
      byMint.set(item.mint, existing ? { ...item, ...existing } : item);
    }
    return [...byMint.values()];
  }, [memePool, cleanDraft.items]);

  const selectedMints = useMemo(
    () => new Set(cleanDraft.items.map((i) => i.mint)),
    [cleanDraft.items],
  );

  // Isolate transient launch receipt & errors whenever connected wallet changes
  useEffect(() => {
    pendingDraftIdRef.current = null;
    const t = setTimeout(() => {
      setLaunchedReceipt(null);
      setDeployError("");
      setBtError("");
    }, 0);
    return () => clearTimeout(t);
  }, [address]);

  function cancelDeploy() {
    abortRef.current?.abort();
    abortRef.current = null;
    submittingRef.current = false;
    setDeployBusy("");
    setDeployError("Deployment cancelled. You can safely retry.");
  }

  const runBacktest = useCallback(
    async (horizon: HorizonDays) => {
      if (cleanDraft.items.length < 2) return;
      setBtLoading(true);
      setBtError("");
      try {
        const res = await fetch("/api/cg/backtest", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            constituents: cleanDraft.items.map((i) => ({
              mint: i.mint,
              symbol: i.symbol,
              mcap:
                i.marketCapUsd > 0 ? i.marketCapUsd : Math.max(1, i.liquidityUsd * 4),
              primaryPoolAddress: i.primaryPoolAddress,
            })),
            rule: cleanDraft.rule,
            maxCap: cleanDraft.maxCapPct / 100,
            days: horizon,
            annualStreamingFeeBps: cleanDraft.streamingFeeBps,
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
      cleanDraft.items,
      cleanDraft.maxCapPct,
      cleanDraft.rule,
      cleanDraft.streamingFeeBps,
      telemetry.allInUserEntryBps,
    ],
  );

  const draftMintsKey = useMemo(
    () => cleanDraft.items.map((i) => i.mint).join(","),
    [cleanDraft.items],
  );

  useEffect(() => {
    const t = setTimeout(() => {
      if (cleanDraft.items.length >= 2) {
        void runBacktest(days);
      } else {
        setBtSummary(null);
      }
    }, 120);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [days, cleanDraft.rule, cleanDraft.maxCapPct, cleanDraft.streamingFeeBps, draftMintsKey]);

  const recomputedView = useMemo(
    () =>
      btSummary
        ? recomputeBacktestView(btSummary, { includeBestCoin, includeWorstCoin })
        : null,
    [btSummary, includeBestCoin, includeWorstCoin],
  );

  const existingNameSet = useMemo(() => new Set(existingIndexNames), [existingIndexNames]);
  const normalizedDraftName = normalizeIndexName(cleanDraft.name);
  const isDuplicateIndexName = Boolean(
    normalizedDraftName &&
      existingNameSet.has(normalizedDraftName) &&
      (!launchedReceipt || normalizeIndexName(launchedReceipt.name) !== normalizedDraftName),
  );

  const suggestedTicker = useMemo(
    () => suggestTickerFromName(cleanDraft.name),
    [cleanDraft.name],
  );

  const showTickerHeadsUp = useMemo(() => {
    if (!customNameEdited || !normalizedDraftName) return false;
    const currentTick = cleanDraft.ticker.trim().toUpperCase();
    if (!currentTick) return true;
    if (lastSpunTicker && currentTick === lastSpunTicker.toUpperCase()) return true;
    const matchedSpin = MEME_NAME_SPINNER_POOL.find(
      (p) => p.ticker.toUpperCase() === currentTick && normalizeIndexName(p.name) !== normalizedDraftName,
    );
    const matchedStarter = STARTER_MEME_INDEXES.find(
      (s) => s.symbol.toUpperCase() === currentTick && normalizeIndexName(s.name) !== normalizedDraftName,
    );
    return Boolean(matchedSpin || matchedStarter);
  }, [customNameEdited, normalizedDraftName, cleanDraft.ticker, lastSpunTicker]);

  function handleSpinMemeName() {
    const currentNorm = normalizeIndexName(cleanDraft.name);
    const unused = MEME_NAME_SPINNER_POOL.filter((item) => {
      const norm = normalizeIndexName(item.name);
      return norm !== currentNorm && !existingNameSet.has(norm);
    });
    const candidates =
      unused.length > 0
        ? unused
        : MEME_NAME_SPINNER_POOL.filter((item) => normalizeIndexName(item.name) !== currentNorm);
    const chosen = candidates[Math.floor(Math.random() * candidates.length)] ?? MEME_NAME_SPINNER_POOL[0];
    setLastSpunTicker(chosen.ticker);
    setCustomNameEdited(false);
    onChangeDraft((d) => ({
      ...d,
      name: chosen.name,
      ticker: chosen.ticker,
      metaTag: chosen.metaTag,
      sleevePct: 0,
    }));
    onNotify(`Rolled unique name: ${chosen.name} ($${chosen.ticker})`);
  }

  function handleToggleCoin(coin: BasketDraftItem) {
    onChangeDraft((prev) => {
      const exists = prev.items.some((x) => x.mint === coin.mint);
      if (exists) {
        return {
          ...prev,
          sleevePct: 0,
          items: prev.items.filter((x) => x.mint !== coin.mint),
        };
      }
      if (prev.items.length >= MAX_BASKET_CONSTITUENTS) return prev;
      return { ...prev, sleevePct: 0, items: [...prev.items, coin] };
    });
  }

  function handleSpinSingleMeme() {
    const wheelCoins = mergedPool.slice(0, 20);
    const unselected = wheelCoins.filter(
      (c) => !selectedMints.has(c.mint) && c.verdict !== "REJECT",
    );
    if (
      unselected.length === 0 ||
      wheelSpinning ||
      cleanDraft.items.length >= MAX_BASKET_CONSTITUENTS
    ) {
      return;
    }

    const winner = unselected[Math.floor(Math.random() * unselected.length)];
    const winnerIdx = Math.max(
      0,
      wheelCoins.findIndex((c) => c.mint === winner.mint),
    );
    const nextRot = computeSingleSpinRotation(wheelRotation, winnerIdx, wheelCoins.length, 4);

    setWheelSpinning(true);
    setWheelRotation(nextRot);

    setTimeout(() => {
      setHighlightedMint(winner.mint);
      setLastLandedSymbol(winner.symbol);
      onChangeDraft((prev) => {
        if (
          prev.items.some((x) => x.mint === winner.mint) ||
          prev.items.length >= MAX_BASKET_CONSTITUENTS
        ) {
          return prev;
        }
        return { ...prev, sleevePct: 0, items: [...prev.items, winner] };
      });
      setWheelSpinning(false);
      onNotify(`Wheel landed on ${winner.symbol} — added to your index!`);
    }, 1460);
  }

  async function handleLaunchCustomVaultOnChain() {
    if (submittingRef.current) return;
    if (!address) return onConnectWallet();
    if (cleanDraft.items.length < MIN_BASKET_CONSTITUENTS) {
      setDeployError(`Pick or spin at least ${MIN_BASKET_CONSTITUENTS} memes first.`);
      return;
    }
    const targetNameNorm = normalizeIndexName(cleanDraft.name || "Ajey Creator Basket");
    if (!targetNameNorm) {
      setDeployError("Enter a unique index name before launching.");
      return;
    }
    if (existingNameSet.has(targetNameNorm)) {
      setDeployError(
        `"${cleanDraft.name.trim()}" is already live on Solana — pick a unique name or click Spin Name.`,
      );
      return;
    }

    submittingRef.current = true;
    abortRef.current?.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    setDeployError("");
    setDeployBusy("Preparing on-chain vault recipe…");
    try {
      const regRes = await fetch("/api/v2/baskets", { cache: "no-store" });
      const regJson = (await regRes.json()) as {
        deployed?: boolean;
        config?: { mintPaused?: boolean } | null;
        sharedMintAltAddress?: string | null;
        testMints?: V2TestMintMeta[];
        baskets?: Array<{
          name?: string;
          constituents: Array<{ mint: string; priceUsd: number }>;
        }>;
        error?: string;
      };
      if (!regRes.ok || !regJson.testMints?.length) {
        throw new Error(regJson.error || "Unable to load Devnet vault registry.");
      }

      // Live uniqueness check right before signing so duplicate index names are never deployed
      const liveNames = (regJson.baskets ?? []).map((b) =>
        normalizeIndexName(String(b.name ?? "")),
      );
      if (liveNames.includes(targetNameNorm)) {
        setExistingIndexNames((prev) => Array.from(new Set([...prev, ...liveNames.filter(Boolean)])));
        throw new Error(
          `"${cleanDraft.name.trim()}" is already live on Solana — choose a unique index name or click Spin Name.`,
        );
      }

      const livePxByDevnetMint = new Map<string, number>();
      for (const b of regJson.baskets ?? []) {
        for (const c of b.constituents ?? []) {
          if (c.priceUsd > 0) livePxByDevnetMint.set(c.mint, c.priceUsd);
        }
      }

      const usedDevnet = new Set<string>();
      const count = Math.min(cleanDraft.items.length, 20, regJson.testMints.length);
      const paired: Array<{
        draftMint: string;
        draftPrice: number;
        tm: V2TestMintMeta;
      }> = [];

      for (let i = 0; i < count; i++) {
        const item = cleanDraft.items[i];
        const exact = regJson.testMints.find(
          (tm) =>
            !usedDevnet.has(tm.mint) &&
            (tm.mainnetMint === item.mint ||
              tm.symbol.toUpperCase() === item.symbol.toUpperCase()),
        );
        const fallback = regJson.testMints.find((tm) => !usedDevnet.has(tm.mint));
        const chosen = exact ?? fallback;
        if (chosen) {
          usedDevnet.add(chosen.mint);
          paired.push({
            draftMint: item.mint,
            draftPrice: item.priceUsd,
            tm: chosen,
          });
        }
      }

      const rawWeights = paired.map(
        (p) => telemetry.weightsByMint[p.draftMint] || 1 / paired.length,
      );
      const weightSum = rawWeights.reduce((s, w) => s + w, 0) || 1;

      const constituents = paired.map((p, idx) => {
        const normWeight = rawWeights[idx] / weightSum;
        const livePx =
          livePxByDevnetMint.get(p.tm.mint) ??
          (p.tm.mainnetMint === p.draftMint && p.draftPrice > 0
            ? p.draftPrice
            : p.tm.referencePriceUsd);
        const safePx = Math.max(livePx, 0.000001);
        const rawUnits = Math.max(
          100,
          Math.round(((1.0 * normWeight) / safePx) * 10 ** p.tm.decimals),
        );
        return {
          mint: new PublicKey(p.tm.mint),
          baseUnits: BigInt(rawUnits),
          isToken2022: p.tm.isToken2022,
        };
      });

      const connection = makeBrowserRpcConnection();
      const creatorPk = new PublicKey(address);
      const cleanName = cleanDraft.name.trim().slice(0, 32) || "Custom Meme Index";
      const cleanSymbol = cleanDraftSymbol(cleanDraft.ticker, "META");

      const draftSig = `${address}:${cleanName}:${cleanSymbol}:${constituents.map((c) => c.mint.toBase58()).join(",")}`;
      let basketId: bigint;
      if (pendingDraftIdRef.current?.sig === draftSig) {
        basketId = pendingDraftIdRef.current.basketId;
      } else {
        basketId = BigInt(Date.now());
        pendingDraftIdRef.current = { sig: draftSig, basketId };
      }

      const capWhole = BigInt(
        Math.max(
          5_000,
          Math.min(25_000, Math.round(telemetry.capacityCapUsd || 25_000)),
        ),
      );

      const created = buildCreateBasketIx({
        creator: creatorPk,
        basketId,
        tier: TIER_CREATOR_STATIC,
        name: cleanName,
        symbol: cleanSymbol,
        metaTag: cleanDraft.metaTag.slice(0, 24) || "creator-meme",
        mintFeeBps: Math.min(50, Math.max(10, cleanDraft.mintFeeBps)),
        redeemFeeBps: Math.min(50, Math.max(10, cleanDraft.mintFeeBps)),
        streamingFeeBps: Math.min(500, Math.max(25, cleanDraft.streamingFeeBps)),
        initialSupplyCapShares: capWhole * SHARE_SCALE,
        constituents,
      });

      let createSig = "";
      const existingBasket = await connection.getAccountInfo(created.basketPda);

      if (!existingBasket) {
        if (constituents.length <= 8) {
          setDeployBusy(
            `Approve launch of $${cleanSymbol} (${constituents.length} memes) in wallet…`,
          );
          const built = await finalizeUnsignedTx(connection, creatorPk, [
            ComputeBudgetProgram.setComputeUnitLimit({ units: 400_000 }),
            created.ix,
            ...created.ataInitIxs,
          ]);
          createSig = await signSendAndConfirmHttp({
            connection,
            tx: built.transaction,
            lastValidBlockHeight: built.lastValidBlockHeight,
            signTransaction,
            walletAddress: address,
            label: `Deploy $${cleanSymbol} (${constituents.length} coins)`,
            basketAddress: created.basketPda.toBase58(),
            signal: ctrl.signal,
            onStatus: (s) => setDeployBusy(`$${cleanSymbol}: ${s}`),
          });
        } else {
          const altAddr =
            regJson.sharedMintAltAddress ??
            "5SDXjCASn5DWspbXmuo53k4vy9xUxPZWYH77t4nCxjFn";
          const altRes = await connection.getAddressLookupTable(new PublicKey(altAddr));
          const tables: AddressLookupTableAccount[] = altRes.value ? [altRes.value] : [];

          setDeployBusy(
            `Approve 1-click launch of $${cleanSymbol} (${constituents.length} memes) in wallet…`,
          );
          const builtV0 = await finalizeVersionedTx(
            connection,
            creatorPk,
            [ComputeBudgetProgram.setComputeUnitLimit({ units: 450_000 }), created.ix],
            tables,
          );
          createSig = await signSendAndConfirmHttp({
            connection,
            tx: builtV0.transaction,
            lastValidBlockHeight: builtV0.lastValidBlockHeight,
            signTransaction,
            walletAddress: address,
            label: `Deploy $${cleanSymbol} (${constituents.length} coins)`,
            basketAddress: created.basketPda.toBase58(),
            signal: ctrl.signal,
            onStatus: (s) => setDeployBusy(`$${cleanSymbol}: ${s}`),
          });
        }
      }

      if (constituents.length > 8 || existingBasket) {
        setDeployBusy(
          `Finalizing ${constituents.length} vault token accounts on Solana Devnet…`,
        );
        const finRes = await fetch("/api/devnet/v2-finalize-vault", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ basketPda: created.basketPda.toBase58() }),
        });
        const finJson = (await finRes.json()) as {
          ok?: boolean;
          signatures?: string[];
          error?: string;
        };
        if (!finRes.ok || !finJson.ok) {
          throw new Error(
            finJson.error ||
              "Vault created on-chain; open Vaults to finish token account setup in 1 click.",
          );
        }
        if (!createSig && finJson.signatures?.[0]) {
          createSig = finJson.signatures[0];
        }
      }

      pendingDraftIdRef.current = null;
      setExistingIndexNames((prev) =>
        Array.from(new Set([...prev, normalizeIndexName(cleanName)])),
      );
      setLaunchedReceipt({
        basketPda: created.basketPda.toBase58(),
        shareMint: created.shareMintPda.toBase58(),
        name: cleanName,
        symbol: cleanSymbol,
        constituentCount: constituents.length,
        signature: createSig,
      });
      setTimeout(() => {
        launchCardRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
      }, 120);
      onNotify(
        `Launched ${cleanName} ($${cleanSymbol}) on Solana! Share your link to let traders Zap in with SOL.`,
      );
    } catch (e) {
      setDeployError(formatSolanaTxError(e));
    } finally {
      abortRef.current = null;
      setDeployBusy("");
      submittingRef.current = false;
    }
  }

  function exportRecipeJson() {
    const payload = {
      schema: "ajey-vault-v2-recipe",
      createdAt: new Date().toISOString(),
      name: cleanDraft.name,
      ticker: cleanDraft.ticker,
      metaTag: cleanDraft.metaTag,
      tier: "CreatorStatic",
      rule: cleanDraft.rule,
      maxCapPct: cleanDraft.maxCapPct,
      fees: {
        zapFeeBps: 50,
        basketMintRedeemBps: cleanDraft.mintFeeBps,
        streamingAnnualBps: cleanDraft.streamingFeeBps,
        creatorBasketSharePct: 60,
        protocolBasketSharePct: 40,
      },
      constituents: cleanDraft.items.map((item) => ({
        mint: item.mint,
        symbol: item.symbol,
        standard: item.standard,
        decimals: item.decimals,
        targetWeightPct: Number(
          ((telemetry.weightsByMint[item.mint] ?? 0) * 100).toFixed(4),
        ),
        referencePriceUsd: item.priceUsd,
      })),
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${cleanDraft.ticker.toLowerCase() || "basket"}-recipe.json`;
    a.click();
    URL.revokeObjectURL(url);
    onNotify("Exported vault recipe JSON.");
  }

  const isJustLaunchedCurrent = Boolean(
    launchedReceipt &&
      normalizeIndexName(launchedReceipt.name) === normalizedDraftName &&
      launchedReceipt.symbol.toUpperCase() === cleanDraft.ticker.trim().toUpperCase(),
  );

  const canLaunchOnChain =
    telemetry.meetsMinimumCount &&
    telemetry.meetsMinEffectiveN &&
    telemetry.atomicNormal.fitsAtomicTx &&
    telemetry.rejectedCount === 0 &&
    !isDuplicateIndexName &&
    Boolean(normalizedDraftName) &&
    !deployBusy;

  const neededMore = Math.max(0, MIN_BASKET_CONSTITUENTS - cleanDraft.items.length);
  const edgeOverMedian = recomputedView
    ? recomputedView.weightedIndexReturnPct - recomputedView.singleCoinMedianReturnPct
    : 0;

  return (
    <div className="lab-workspace create-arcade-flow">
      <div className="create-arcade-head">
        <div>
          <h1>
            <Chrome>Spin, prove</Chrome> <Neon className="h1-punch">&amp; launch</Neon>
          </h1>
          <p className="lab-lead">
            Spin a diversified Solana meme hand, verify its CoinGecko ROI against solo rugs, and
            launch your own ticker in 1 signature to earn 60% of every trade fee.
          </p>
        </div>
      </div>

      {/* CELEBRATORY VIRAL SHARE CARD WITH LIVE SOCIAL PREVIEW IMAGE */}
      {launchedReceipt && (
        <section ref={launchCardRef} className="viral-launch-card" role="status">
          <div className="viral-launch-grid">
            <div className="viral-launch-copy">
              <span className="verdict-pill admit">
                <Check size={12} /> LIVE ON SOLANA · 60% CREATOR FEE ACTIVE
              </span>
              <h2>
                {launchedReceipt.name} (${launchedReceipt.symbol}) Is Live!
              </h2>
              <p className="lab-sub">
                {launchedReceipt.constituentCount} memes bundled into Vault{" "}
                <code>{launchedReceipt.basketPda.slice(0, 8)}…</code>
                {launchedReceipt.signature && (
                  <>
                    {" "}
                    ·{" "}
                    <a
                      href={`https://explorer.solana.com/tx/${launchedReceipt.signature}?cluster=devnet`}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-explorer-link"
                    >
                      View Tx <ExternalLink size={11} />
                    </a>
                  </>
                )}
              </p>

              <div className="viral-launch-actions">
                <button
                  type="button"
                  className="meta-btn-primary"
                  onClick={() => onOpenVaults(launchedReceipt.basketPda)}
                >
                  <Zap size={14} /> Zap SOL into ${launchedReceipt.symbol}
                </button>
                <button
                  type="button"
                  className="meta-btn-secondary"
                  onClick={() => {
                    const link = buildVaultSharePermalink(
                      window.location.origin,
                      launchedReceipt.basketPda,
                    );
                    void navigator.clipboard.writeText(link);
                    setCopiedKind("link");
                    onNotify("Copied Instant Zap & Solana Blink link!");
                    setTimeout(() => setCopiedKind(null), 2200);
                  }}
                >
                  {copiedKind === "link" ? <Check size={14} /> : <Copy size={14} />}
                  {copiedKind === "link" ? "Link Copied!" : "Copy Zap & Blink Link"}
                </button>
                <button
                  type="button"
                  className="meta-btn-secondary"
                  onClick={() => {
                    const permalink = buildVaultSharePermalink(
                      window.location.origin,
                      launchedReceipt.basketPda,
                    );
                    window.open(
                      buildVaultXShareUrl({
                        name: launchedReceipt.name,
                        symbol: launchedReceipt.symbol,
                        constituentCount: launchedReceipt.constituentCount,
                        permalink,
                      }),
                      "_blank",
                      "noopener,noreferrer",
                    );
                  }}
                >
                  <Share2 size={14} /> Post on X
                </button>
                <button
                  type="button"
                  className="lab-btn-ghost compact"
                  onClick={onOpenLeaderboards}
                >
                  <Award size={14} /> Leaderboards
                </button>
              </div>
              <p className="blink-explainer-line">
                One <code>/zap/{launchedReceipt.basketPda.slice(0, 6)}…</code> link embeds your
                live preview card on X, opens direct 1-click SOL Zap on mobile &amp; web, and
                unfurls as a native Solana Blink via <code>actions.json</code>.
              </p>
            </div>

            <div className="viral-og-preview-wrap">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={`/og/vault/${encodeURIComponent(launchedReceipt.basketPda)}`}
                alt={`Social link preview card for ${launchedReceipt.name}`}
                className="viral-og-preview-img"
              />
            </div>
          </div>
        </section>
      )}

      {/* ZONE 1: MEME ROULETTE SPIN WHEEL + VISUAL COIN DECK */}
      <section className="lab-section arcade-zone" aria-label="Pick or spin your memes">
        <div className="arcade-zone-head">
          <div>
            <h2>Pick or Spin Your Memes</h2>
            <p className="lab-sub">
              Spin the wheel to randomly land on 1 meme at a time, load a quick pack, or tap coins
              directly (5 to 20 memes).
            </p>
          </div>
          <div className="arcade-count-badge tabular-nums">
            <span className={cleanDraft.items.length >= MIN_BASKET_CONSTITUENTS ? "ready" : "need"}>
              {cleanDraft.items.length} / {MAX_BASKET_CONSTITUENTS} selected
            </span>
            {neededMore > 0 && <small>Pick {neededMore} more</small>}
          </div>
        </div>

        {/* Starter Pack Presets */}
        <div className="starter-remix-bar">
          <span className="lab-muted">Quick packs:</span>
          {STARTER_MEME_INDEXES.map((pack) => (
            <button
              key={pack.id}
              type="button"
              className={
                cleanDraft.ticker.toUpperCase() === pack.symbol
                  ? "preset-chip active"
                  : "preset-chip"
              }
              onClick={() =>
                pack.id === "cult20"
                  ? void onLoadCult20(false)
                  : void onLoadStarterPack(pack, false)
              }
            >
              ${pack.symbol} · {pack.name}
            </button>
          ))}
          {cleanDraft.items.length > 0 && (
            <button
              type="button"
              className="preset-chip clear-chip"
              onClick={() =>
                onChangeDraft((prev) => ({ ...prev, sleevePct: 0, items: [] }))
              }
            >
              <Trash2 size={12} /> Clear
            </button>
          )}
        </div>

        <div className="arcade-picker-grid">
          <MemeRouletteWheel
            pool={mergedPool}
            selectedMints={selectedMints}
            rotationDeg={wheelRotation}
            spinning={wheelSpinning}
            highlightedMint={highlightedMint}
            lastLandedSymbol={lastLandedSymbol}
            onSpinOne={handleSpinSingleMeme}
            onToggleToken={handleToggleCoin}
          />

          <div className="meme-deck-panel">
            {poolLoading && mergedPool.length === 0 ? (
              <div className="bt-skeleton" aria-busy="true" />
            ) : (
              <div className="meme-deck-grid" role="group" aria-label="Solana meme tokens">
                {mergedPool.map((coin) => {
                  const selected = selectedMints.has(coin.mint);
                  const weightPct = (telemetry.weightsByMint[coin.mint] ?? 0) * 100;
                  const chg = coin.priceChange24hPct;
                  return (
                    <button
                      key={coin.mint}
                      type="button"
                      aria-pressed={selected}
                      className={selected ? "meme-tile selected" : "meme-tile"}
                      onClick={() => handleToggleCoin(coin)}
                    >
                      <div className="meme-tile-top">
                        {coin.imageUrl ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={coin.imageUrl}
                            alt=""
                            className="meme-tile-avatar"
                            loading="lazy"
                          />
                        ) : (
                          <span className="meme-tile-fallback">
                            {coin.symbol.replace(/^\$/, "").slice(0, 2)}
                          </span>
                        )}
                        <span className="meme-tile-sym">{coin.symbol}</span>
                        {selected && (
                          <span className="meme-tile-weight tabular-nums">
                            {weightPct.toFixed(0)}%
                          </span>
                        )}
                      </div>
                      <div className="meme-tile-sub tabular-nums">
                        {chg !== null && chg !== undefined ? (
                          <span className={chg >= 0 ? "lab-pos" : "lab-neg"}>
                            {formatSignedPct(chg, 1)}
                          </span>
                        ) : (
                          <span className="lab-muted">{formatCompactUsd(coin.liquidityUsd)}</span>
                        )}
                        <span className="meme-tile-check">
                          {selected ? <Check size={12} /> : "+"}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}

            <div className="meme-deck-foot">
              <span className="lab-muted">
                All 20 coins pass Solana revoked mint/freeze authority checks.
              </span>
              <button type="button" className="text-link-btn" onClick={onBackToDiscover}>
                + Browse Trending Runners on Discover <ArrowRight size={13} />
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* ZONE 2: COINGECKO HISTORICAL % ROI BACKTEST WITH Y-AXIS & OUTLIER TOGGLES */}
      <section
        className={
          xray ? "lab-section arcade-zone xray-outline" : "lab-section arcade-zone"
        }
        aria-label="CoinGecko ROI backtest"
      >
        <div className="arcade-zone-head">
          <div>
            <h2>CoinGecko Historical ROI Proof</h2>
            <p className="lab-sub">
              Weighted index return vs. single-coin median from real CoinGecko DEX pool OHLCV.
              Toggle the best or worst coin in/out to stress-test outlier impact.
            </p>
          </div>

          <div className="roi-period-bar">
            <div className="lab-segmented" role="group" aria-label="Backtest timeframe">
              {(
                [
                  [7, "7D"],
                  [30, "30D"],
                  [90, "90D"],
                  [180, "180D"],
                  [365, "1Y"],
                ] as [HorizonDays, string][]
              ).map(([d, label]) => (
                <button
                  key={d}
                  type="button"
                  className={days === d ? "active" : ""}
                  onClick={() => setDays(d)}
                >
                  {label}
                </button>
              ))}
            </div>
            <button
              type="button"
              className="lab-btn-ghost compact"
              onClick={() => void runBacktest(days)}
              disabled={btLoading || cleanDraft.items.length < 2}
              title="Re-fetch live CoinGecko OHLCV"
            >
              <RefreshCw size={13} className={btLoading ? "spin" : ""} />{" "}
              {btLoading ? "Loading…" : "Refresh"}
            </button>
          </div>
        </div>

        <ApiXrayInspector
          active={xray}
          traces={btTraces}
          label="CoinGecko Token-Level OHLCV & Token Multi (/tokens/{mint}/ohlcv)"
        />

        {cleanDraft.items.length < 2 ? (
          <div className="arcade-chart-empty">
            <p>Spin the Meme Wheel or tap at least 2 coins above to plot live CoinGecko ROI.</p>
            <button
              type="button"
              className="meta-btn-primary"
              onClick={handleSpinSingleMeme}
              disabled={wheelSpinning || mergedPool.length === 0}
            >
              <Sparkles size={15} /> Spin Wheel (+1 Meme)
            </button>
          </div>
        ) : btError ? (
          <div className="lab-error" role="alert">
            <span>{btError}</span>
            <button type="button" onClick={() => void runBacktest(days)}>
              Retry
            </button>
          </div>
        ) : btLoading && !recomputedView ? (
          <div className="bt-skeleton" aria-busy="true" />
        ) : recomputedView && btSummary ? (
          <>
            {/* Interactive Outlier Inclusion & Overlay Toggles */}
            <div className="roi-toggles-row">
              {recomputedView.bestCoin && (
                <button
                  type="button"
                  aria-pressed={includeBestCoin}
                  className={
                    includeBestCoin ? "outlier-toggle active best" : "outlier-toggle muted"
                  }
                  onClick={() => setIncludeBestCoin((v) => !v)}
                >
                  {includeBestCoin ? <Check size={13} /> : <X size={13} />}
                  <span>
                    {includeBestCoin ? "Included" : "Excluded"} Best:{" "}
                    <strong>{recomputedView.bestCoin.symbol}</strong> (
                    {formatSignedPct(recomputedView.bestCoin.returnPct)})
                  </span>
                </button>
              )}

              {recomputedView.worstCoin &&
                recomputedView.worstCoin.mint !== recomputedView.bestCoin?.mint && (
                  <button
                    type="button"
                    aria-pressed={includeWorstCoin}
                    className={
                      includeWorstCoin
                        ? "outlier-toggle active worst"
                        : "outlier-toggle muted"
                    }
                    onClick={() => setIncludeWorstCoin((v) => !v)}
                  >
                    {includeWorstCoin ? <Check size={13} /> : <X size={13} />}
                    <span>
                      {includeWorstCoin ? "Included" : "Excluded"} Worst:{" "}
                      <strong>{recomputedView.worstCoin.symbol}</strong> (
                      {formatSignedPct(recomputedView.worstCoin.returnPct)})
                    </span>
                  </button>
                )}

              <div className="roi-overlay-toggles">
                <button
                  type="button"
                  aria-pressed={showOutlierCurves}
                  className={showOutlierCurves ? "chip active" : "chip"}
                  onClick={() => setShowOutlierCurves((v) => !v)}
                >
                  Best/Worst Lines
                </button>
                <button
                  type="button"
                  aria-pressed={showSolCurve}
                  className={showSolCurve ? "chip active" : "chip"}
                  onClick={() => setShowSolCurve((v) => !v)}
                >
                  SOL Line
                </button>
              </div>
            </div>

            {/* 3 Clear Headline Proof Cards */}
            <div className="roi-headline-strip tabular-nums">
              <div className="roi-stat-box primary-stat">
                <span>
                  Weighted Index ROI ({recomputedView.includedCount}/{recomputedView.totalCount}{" "}
                  coins · {btSummary.daysObserved}d)
                </span>
                <strong
                  className={
                    recomputedView.weightedIndexReturnPct >= 0 ? "lab-pos" : "lab-neg"
                  }
                >
                  {formatSignedPct(recomputedView.weightedIndexReturnPct, 1)}
                </strong>
                <small>
                  $1,000 → $
                  {Math.max(
                    0,
                    1000 * (1 + recomputedView.weightedIndexReturnPct / 100),
                  ).toFixed(0)}{" "}
                  net of fees
                </small>
              </div>

              <div className="roi-stat-box">
                <span>Accurate Single-Coin Median</span>
                <strong
                  className={
                    recomputedView.singleCoinMedianReturnPct >= 0 ? "lab-pos" : "lab-neg"
                  }
                >
                  {formatSignedPct(recomputedView.singleCoinMedianReturnPct, 1)}
                </strong>
                <small className={edgeOverMedian >= 0 ? "lab-pos" : "lab-muted"}>
                  Index vs. Median: {formatSignedPct(edgeOverMedian, 1)}
                </small>
              </div>

              <div className="roi-stat-box">
                <span>Drawdown &amp; CoinGecko Pool Depth</span>
                <strong>−{recomputedView.maxDrawdownPct.toFixed(1)}% max DD</strong>
                <small>
                  Pool Reserve {formatCompactUsd(btSummary.totalPoolLiquidityUsd)} · 24h DEX Vol{" "}
                  {formatCompactUsd(btSummary.total24hDexVolumeUsd)}
                </small>
              </div>
            </div>

            <BacktestRoiChart
              view={recomputedView}
              showOutlierCurves={showOutlierCurves}
              showSolCurve={showSolCurve}
            />

            {/* Maximized CoinGecko Constituent Breakdown (Best -> Worst) */}
            {btSummary.constituents.length > 0 && (
              <div className="cg-constituent-breakdown">
                <div className="cg-breakdown-head">
                  <span>
                    CoinGecko Constituent Performance ({btSummary.daysObserved}d ROI · Pool Depth ·
                    24h Vol)
                  </span>
                  {btSummary.constituents.length > 6 && (
                    <button
                      type="button"
                      className="text-link-btn"
                      onClick={() => setShowAllCoinsBreakdown((v) => !v)}
                    >
                      {showAllCoinsBreakdown
                        ? "Show Top & Bottom 6"
                        : `Show All ${btSummary.constituents.length} Coins`}
                    </button>
                  )}
                </div>

                <div className="cg-breakdown-grid tabular-nums">
                  {(showAllCoinsBreakdown || btSummary.constituents.length <= 6
                    ? btSummary.constituents
                    : [
                        ...btSummary.constituents.slice(0, 3),
                        ...btSummary.constituents.slice(-3),
                      ]
                  ).map((c) => {
                    const isBest = c.mint === btSummary.bestCoin?.mint;
                    const isWorst =
                      c.mint === btSummary.worstCoin?.mint &&
                      btSummary.constituents.length > 1;
                    const excluded =
                      (isBest && !includeBestCoin) || (isWorst && !includeWorstCoin);
                    return (
                      <div
                        key={c.mint}
                        className={
                          excluded
                            ? "cg-coin-stat excluded"
                            : isBest
                              ? "cg-coin-stat best"
                              : isWorst
                                ? "cg-coin-stat worst"
                                : "cg-coin-stat"
                        }
                      >
                        <div className="cg-coin-stat-top">
                          {c.imageUrl ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img src={c.imageUrl} alt="" className="meme-tile-avatar" />
                          ) : (
                            <span className="meme-tile-fallback">
                              {c.symbol.replace(/^\$/, "").slice(0, 2)}
                            </span>
                          )}
                          <strong>{c.symbol}</strong>
                          {isBest && <span className="cg-rank-tag best">BEST</span>}
                          {isWorst && <span className="cg-rank-tag worst">WORST</span>}
                          <span
                            className={
                              c.returnPct >= 0
                                ? "cg-coin-roi lab-pos"
                                : "cg-coin-roi lab-neg"
                            }
                          >
                            {formatSignedPct(c.returnPct, 1)}
                          </span>
                        </div>
                        <div className="cg-coin-stat-meta">
                          <span>Wt {c.weightPct.toFixed(1)}%</span>
                          <span>Depth {formatCompactUsd(c.liquidityUsd)}</span>
                          <span>24h Vol {formatCompactUsd(c.volume24hUsd)}</span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            <CoinGeckoAttribution mode="both" />
          </>
        ) : null}
      </section>

      {/* ZONE 3: MINIMALIST NAME & 1-CLICK LAUNCH BAR */}
      <section className="lab-section arcade-zone launch-zone" aria-label="Name and launch index">
        {deployError && (
          <div className="lab-alert-error" role="alert">
            {deployError}
          </div>
        )}
        {deployBusy && (
          <div className="lab-alert-info busy-with-cancel" role="status">
            <span>{deployBusy}</span>
            <button type="button" className="lab-btn-ghost compact" onClick={cancelDeploy}>
              <X size={13} /> Cancel
            </button>
          </div>
        )}

        <div className="arcade-launch-bar">
          <div className="arcade-identity-inputs">
            <label className="lab-field grow">
              <span>Index Name (must be unique)</span>
              <input
                type="text"
                maxLength={32}
                placeholder="e.g. Left Curve Legends"
                value={cleanDraft.name}
                onChange={(e) => {
                  setCustomNameEdited(true);
                  setDeployError("");
                  onChangeDraft((d) => ({ ...d, sleevePct: 0, name: e.target.value }));
                }}
              />
            </label>
            <label className="lab-field ticker-field">
              <span>$Ticker</span>
              <input
                type="text"
                maxLength={8}
                placeholder="LEFT"
                value={cleanDraft.ticker}
                onChange={(e) => {
                  setLastSpunTicker(null);
                  setCustomNameEdited(false);
                  onChangeDraft((d) => ({
                    ...d,
                    sleevePct: 0,
                    ticker: e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ""),
                  }));
                }}
              />
            </label>
            <button
              type="button"
              className="meta-btn-secondary spin-name-btn"
              onClick={handleSpinMemeName}
            >
              <Dices size={14} /> Spin Name
            </button>
          </div>

          {isJustLaunchedCurrent && launchedReceipt ? (
            <div className="post-launch-cta-group">
              <button
                type="button"
                className="arcade-launch-cta"
                onClick={() => onOpenVaults(launchedReceipt.basketPda)}
              >
                <Zap size={17} /> View &amp; Zap ${launchedReceipt.symbol} Live{" "}
                <ArrowRight size={16} />
              </button>
              <button
                type="button"
                className="meta-btn-secondary"
                onClick={() => {
                  setLaunchedReceipt(null);
                  handleSpinMemeName();
                }}
              >
                Build Another
              </button>
            </div>
          ) : (
            <button
              type="button"
              className="arcade-launch-cta"
              onClick={() => void handleLaunchCustomVaultOnChain()}
              disabled={!canLaunchOnChain && Boolean(address)}
            >
              <Sparkles size={17} />
              {!address
                ? `Connect Wallet to Launch $${cleanDraft.ticker || "INDEX"}`
                : isDuplicateIndexName
                  ? "Pick a Unique Index Name"
                  : neededMore > 0
                    ? `Pick ${neededMore} More Meme${neededMore > 1 ? "s" : ""} to Launch`
                    : `Launch $${cleanDraft.ticker || "INDEX"} On-Chain (Earn 60% SOL Fees)`}
            </button>
          )}
        </div>

        {isDuplicateIndexName && (
          <div className="compose-gate-warning" role="alert" style={{ marginTop: "12px" }}>
            <AlertTriangle size={15} />
            <span>
              <strong>&ldquo;{cleanDraft.name.trim()}&rdquo;</strong> is already live on Solana.
              Every index name must be unique.
            </span>
            <button
              type="button"
              className="meta-btn-secondary compact-fix-btn"
              onClick={handleSpinMemeName}
            >
              <Dices size={13} /> Roll Unique Name
            </button>
          </div>
        )}

        {showTickerHeadsUp && !isDuplicateIndexName && (
          <div className="ticker-headsup-banner" role="status">
            <AlertTriangle size={14} />
            <span>
              Heads up: you entered a custom index name, but your ticker is still{" "}
              <strong>${cleanDraft.ticker || "INDEX"}</strong> from a previous preset.
            </span>
            <button
              type="button"
              className="meta-btn-secondary compact-fix-btn"
              onClick={() => {
                setLastSpunTicker(null);
                setCustomNameEdited(false);
                onChangeDraft((d) => ({ ...d, sleevePct: 0, ticker: suggestedTicker }));
              }}
            >
              Use ${suggestedTicker}
            </button>
          </div>
        )}

        {!telemetry.meetsMinEffectiveN && telemetry.meetsMinimumCount && (
          <div className="compose-gate-warning" role="status" style={{ marginTop: "12px" }}>
            <AlertTriangle size={15} />
            <span>
              Diversification check: Effective N is {telemetry.effectiveCount.toFixed(1)} (min 4.0).
            </span>
            <button
              type="button"
              className="meta-btn-secondary compact-fix-btn"
              onClick={() =>
                onChangeDraft((d) => ({
                  ...d,
                  sleevePct: 0,
                  rule: RECOMMENDED_DEFAULTS.rule,
                  maxCapPct: RECOMMENDED_DEFAULTS.maxCapPct,
                }))
              }
            >
              Auto-Fix Weights
            </button>
          </div>
        )}

        {/* Progressive Disclosure: Smart Defaults Summary + Clean Customize Pill Button */}
        <div className="arcade-defaults-bar">
          <span className="lab-muted tabular-nums">
            Active:{" "}
            <b>
              {cleanDraft.rule === "sqrt_mcap_capped"
                ? `Capped √MCap (${cleanDraft.maxCapPct}%)`
                : cleanDraft.rule === "equal"
                  ? "Equal Weight"
                  : "Market Cap (24% Cap)"}
            </b>{" "}
            · <b>{(cleanDraft.mintFeeBps / 100).toFixed(2)}%</b> trade fee (You keep 60%) ·{" "}
            <b>{(cleanDraft.streamingFeeBps / 100).toFixed(2)}%/yr</b> stream ·{" "}
            <b>{formatCompactUsd(telemetry.capacityCapUsd)}</b> 2% depth cap
          </span>
          <button
            type="button"
            className={showCustomize ? "customize-toggle-btn active" : "customize-toggle-btn"}
            aria-expanded={showCustomize}
            onClick={() => setShowCustomize((v) => !v)}
          >
            <SlidersHorizontal size={14} />
            <span>Customize Fees &amp; Weights</span>
            {showCustomize ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
          </button>
        </div>

        {showCustomize && (
          <div className="arcade-customize-drawer enhanced">
            {/* WEIGHTING METHOD + CLEAR EXPLAINER */}
            <div className="customize-panel-card">
              <div className="customize-panel-head">
                <span className="lab-label">1. Weighting Method</span>
                <span className="rec-badge">Recommended: Capped √MCap</span>
              </div>
              <div className="lab-segmented full" role="group" aria-label="Weighting rule">
                {(
                  [
                    ["sqrt_mcap_capped", "Capped √MCap (Rec)"],
                    ["equal", "Equal Weight"],
                    ["mcap", "Market Cap (24% Cap)"],
                  ] as [WeightingRule, string][]
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    className={cleanDraft.rule === key ? "active" : ""}
                    onClick={() =>
                      onChangeDraft((d) => ({ ...d, sleevePct: 0, rule: key }))
                    }
                  >
                    {label}
                  </button>
                ))}
              </div>
              <div className="customize-explainer-box">
                {cleanDraft.rule === "sqrt_mcap_capped" ? (
                  <p>
                    <strong>Capped √MCap (Recommended Default):</strong> Weights each meme by the
                    square root of its Market Cap with a single-coin cap. Bigger, deeper coins get
                    modestly higher weight without letting 1 mega-cap hijack your whole basket —
                    best balance of upside and crash protection.
                  </p>
                ) : cleanDraft.rule === "equal" ? (
                  <p>
                    <strong>Equal Weight:</strong> Splits the index evenly (1 / N per coin). Gives
                    maximum diversification and bigger upside when smaller memes pump, with higher
                    volatility from smaller-cap constituents.
                  </p>
                ) : (
                  <p>
                    <strong>Market Cap (24% Diversification Cap):</strong> Tilts toward the largest
                    established memes while capping any single coin at 24% so diversification
                    always stays safe (Effective N &ge; 4.0). Lower small-cap tail risk, tracks
                    large-cap meme leaders closely.
                  </p>
                )}
              </div>
            </div>

            {/* CREATOR TRADE FEE + EARNINGS EXPLAINER */}
            <div className="customize-panel-card">
              <div className="customize-panel-head tabular-nums">
                <span className="lab-label">2. Creator Trade Fee (60% You / 40% Protocol)</span>
                <div className="customize-val-group">
                  <span className="rec-badge">Rec: 0.25%</span>
                  <strong>{(cleanDraft.mintFeeBps / 100).toFixed(2)}%</strong>
                </div>
              </div>
              <input
                type="range"
                min={10}
                max={50}
                step={5}
                value={cleanDraft.mintFeeBps}
                onChange={(e) =>
                  onChangeDraft((d) => ({
                    ...d,
                    sleevePct: 0,
                    mintFeeBps: Number(e.target.value),
                  }))
                }
                className="lab-range"
                aria-label="Creator trade fee bps"
              />
              <div className="customize-explainer-box tabular-nums">
                <p>
                  Charged once whenever someone <strong>Zaps in (buys)</strong> or{" "}
                  <strong>Redeems (sells)</strong> your index. <strong>60% goes to you</strong>{" "}
                  ({(telemetry.creatorMintTakeBps / 100).toFixed(2)}% per trade). Lower fees
                  (0.10%–0.25%) attract more traders &amp; volume; higher fees (0.35%–0.50%) earn
                  more per trade but can reduce inflows.
                </p>
                <small className="earn-est-line">
                  At $100k daily volume &rarr;{" "}
                  <strong>
                    ~${((100_000 * telemetry.creatorMintTakeBps) / 10_000).toFixed(0)}/day
                  </strong>{" "}
                  to your wallet
                </small>
              </div>
            </div>

            {/* ANNUAL STREAMING FEE + EARNINGS EXPLAINER */}
            <div className="customize-panel-card">
              <div className="customize-panel-head tabular-nums">
                <span className="lab-label">3. Annual Streaming Fee</span>
                <div className="customize-val-group">
                  <span className="rec-badge">Rec: 1.50%/yr</span>
                  <strong>{(cleanDraft.streamingFeeBps / 100).toFixed(2)}%/yr</strong>
                </div>
              </div>
              <input
                type="range"
                min={25}
                max={500}
                step={25}
                value={cleanDraft.streamingFeeBps}
                onChange={(e) =>
                  onChangeDraft((d) => ({
                    ...d,
                    sleevePct: 0,
                    streamingFeeBps: Number(e.target.value),
                  }))
                }
                className="lab-range"
                aria-label="Annual streaming fee bps"
              />
              <div className="customize-explainer-box tabular-nums">
                <p>
                  Ongoing management fee (like an ETF expense ratio) accrued continuously via
                  on-chain multiplier <em>k</em>. <strong>60% accrues to you</strong> (
                  {((cleanDraft.streamingFeeBps * 0.6) / 100).toFixed(2)}%/yr) while holders stay
                  in your vault. Lower (1.00%–1.50%/yr) keeps long-term holders happy; higher
                  (2.50%–5.00%/yr) yields more on sticky TVL but creates visible daily NAV drag.
                </p>
                <small className="earn-est-line">
                  At $250k TVL &rarr;{" "}
                  <strong>
                    ~${((250_000 * cleanDraft.streamingFeeBps * 0.6) / 10_000).toLocaleString("en-US", {
                      maximumFractionDigits: 0,
                    })}
                    /yr
                  </strong>{" "}
                  passive creator fees
                </small>
              </div>
            </div>

            <div className="arcade-customize-foot tabular-nums">
              <span className="lab-muted">
                Solana v0 Budget: {telemetry.atomicNormal.totalAccounts}/64 accts · Effective N:{" "}
                <strong>{telemetry.effectiveCount.toFixed(2)}</strong> (min 4.0)
              </span>
              <div className="lab-header-actions">
                <button
                  type="button"
                  className="lab-btn-ghost compact"
                  onClick={() => {
                    onChangeDraft((d) => ({
                      ...d,
                      sleevePct: 0,
                      rule: RECOMMENDED_DEFAULTS.rule,
                      maxCapPct: RECOMMENDED_DEFAULTS.maxCapPct,
                      mintFeeBps: RECOMMENDED_DEFAULTS.mintFeeBps,
                      streamingFeeBps: RECOMMENDED_DEFAULTS.streamingFeeBps,
                    }));
                    onNotify("Reset weighting & fees to recommended defaults (Capped √MCap · 0.25% · 1.50%/yr).");
                  }}
                >
                  Reset to Recommended
                </button>
                <button type="button" className="lab-btn-ghost compact" onClick={exportRecipeJson}>
                  <Download size={13} /> Export Recipe JSON
                </button>
              </div>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
