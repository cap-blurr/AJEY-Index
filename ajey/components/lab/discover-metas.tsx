"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Check,
  ExternalLink,
  Flame,
  Layers,
  Plus,
  RefreshCw,
  Search,
  Share2,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Zap,
} from "lucide-react";
import { HostBubble } from "@/components/app/hosts";
import { Chrome, Neon } from "@/components/landing/ui";
import {
  STARTER_MEME_INDEXES,
  buildVaultSharePermalink,
  type StarterIndexPack,
} from "@/lib/starter-indexes";
import {
  ApiXrayInspector,
  CoinGeckoAttribution,
  type XrayTraceItem,
} from "./attribution";
import {
  formatCompactUsd,
  formatTokenPrice,
  MAX_BASKET_CONSTITUENTS,
  type BasketDraft,
  type BasketDraftItem,
} from "./basket-state";
import type { RiskVerdict } from "@/lib/coingecko/risk-engine";
import type { TokenStandard } from "@/lib/coingecko/solana-mints";

type MetaRow = {
  id: string;
  name: string;
  description: string;
  h1VolChangePct: number;
  h6VolChangePct: number;
  h24VolChangePct: number;
  reserveUsd: number;
  fdvUsd: number;
  h24VolumeUsd: number;
  h24TxCount: number;
  heatScore: number;
  momentumLabel: "SURGING" | "ACTIVE" | "COOLING";
  liquidityGrade: "DEEP" | "MODERATE" | "THIN";
};

type DiscoverTokenRow = {
  mint: string;
  symbol: string;
  name: string;
  imageUrl: string | null;
  decimals: number | null;
  standard: TokenStandard;
  primaryPoolAddress?: string;
  dex?: string | null;
  priceUsd: number;
  marketCapUsd: number | null;
  fdvUsd: number | null;
  liquidityUsd: number;
  volume24hUsd: number;
  priceChange1hPct?: number | null;
  priceChange6hPct?: number | null;
  priceChange24hPct?: number | null;
  buys1h?: number;
  sells1h?: number;
  gtScore: number | null;
  lpAdjustedTop10Pct: number | null;
  depthBudgetUsd: number;
  risk: {
    verdict: RiskVerdict;
    score: number;
    flags: string[];
  };
};

type Lane = "megafilter" | "trending" | "new" | "cult20" | "category" | "search";

type Props = {
  draft: BasketDraft;
  xray: boolean;
  onToggleToken: (item: BasketDraftItem) => void;
  onBunchTokens: (meta: { name: string; ticker: string; metaTag: string }, items: BasketDraftItem[]) => void;
  onLoadCult20: (openComposerAfter?: boolean) => Promise<void>;
  onLoadStarterPack: (pack: StarterIndexPack, openComposerAfter?: boolean) => Promise<void>;
  onTradeStarterSymbol: (symbol: string) => void;
  onNotify: (msg: string) => void;
};

function toDraftItem(row: DiscoverTokenRow): BasketDraftItem {
  return {
    mint: row.mint,
    symbol: row.symbol,
    name: row.name,
    imageUrl: row.imageUrl,
    standard: row.standard ?? "spl",
    decimals: row.decimals ?? 6,
    priceUsd: row.priceUsd || 0,
    marketCapUsd: row.marketCapUsd ?? row.fdvUsd ?? Math.max(1, row.liquidityUsd * 4),
    liquidityUsd: row.liquidityUsd || 0,
    volume24hUsd: row.volume24hUsd || 0,
    primaryPoolAddress: row.primaryPoolAddress,
    gtScore: row.gtScore,
    lpAdjustedTop10Pct: row.lpAdjustedTop10Pct,
    verdict: row.risk.verdict,
  };
}

function PctCell({ value }: { value: number | null | undefined }) {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return <span className="lab-muted">—</span>;
  }
  const cls = value > 0 ? "lab-pos" : value < 0 ? "lab-neg" : "lab-muted";
  return (
    <span className={cls}>
      {value > 0 ? "+" : ""}
      {value.toFixed(1)}%
    </span>
  );
}

export default function DiscoverMetas({
  draft,
  xray,
  onToggleToken,
  onBunchTokens,
  onLoadCult20,
  onLoadStarterPack,
  onTradeStarterSymbol,
  onNotify,
}: Props) {
  const [copiedStarter, setCopiedStarter] = useState<string | null>(null);
  const [metaSort, setMetaSort] = useState<"heat" | "volume" | "surge">("heat");
  const [metas, setMetas] = useState<MetaRow[]>([]);
  const [metaLoading, setMetaLoading] = useState(true);
  const [metaError, setMetaError] = useState("");
  const [metaTraces, setMetaTraces] = useState<XrayTraceItem[]>([]);
  const [bunchingId, setBunchingId] = useState<string | null>(null);

  const [lane, setLane] = useState<Lane>("megafilter");
  const [activeCategory, setActiveCategory] = useState<{ id: string; name: string } | null>(null);
  const [searchInput, setSearchInput] = useState("");
  const [appliedQuery, setAppliedQuery] = useState("");
  const [tokens, setTokens] = useState<DiscoverTokenRow[]>([]);
  const [tokensLoading, setTokensLoading] = useState(true);
  const [tokensError, setTokensError] = useState("");
  const [tokenTraces, setTokenTraces] = useState<XrayTraceItem[]>([]);

  const selectedMints = useMemo(() => new Set(draft.items.map((i) => i.mint)), [draft.items]);

  const loadMetas = useCallback(async (sortMode: "heat" | "volume" | "surge") => {
    setMetaLoading(true);
    setMetaError("");
    try {
      const res = await fetch(`/api/cg/metas?sort=${sortMode}`);
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Unable to load narratives.");
      setMetas(json.metas ?? []);
      setMetaTraces(json._xray ?? []);
    } catch (e) {
      setMetaError(e instanceof Error ? e.message : "Unable to load narratives.");
    } finally {
      setMetaLoading(false);
    }
  }, []);

  useEffect(() => {
    const t = setTimeout(() => void loadMetas(metaSort), 0);
    return () => clearTimeout(t);
  }, [loadMetas, metaSort]);

  const loadTokens = useCallback(
    async (targetLane: Lane, cat?: { id: string; name: string } | null, q?: string) => {
      setTokensLoading(true);
      setTokensError("");
      try {
        if (targetLane === "cult20") {
          const res = await fetch("/api/cg/cult20-audit");
          const json = await res.json();
          if (!res.ok) throw new Error(json.error || "Unable to load CULT20 audit.");
          const mapped: DiscoverTokenRow[] = (json.constituents ?? []).map(
            (c: Record<string, unknown>) => ({
              mint: String(c.mint),
              symbol: String(c.symbol),
              name: String(c.name),
              imageUrl: null,
              decimals: typeof c.decimals === "number" ? c.decimals : 6,
              standard: (c.standard as TokenStandard) ?? "spl",
              priceUsd: Number(c.livePriceUsd ?? c.referencePrice ?? 0),
              marketCapUsd: c.marketCapUsd != null ? Number(c.marketCapUsd) : null,
              fdvUsd: null,
              liquidityUsd: Number(c.liquidityUsd ?? 0),
              volume24hUsd: Number(c.volume24hUsd ?? 0),
              priceChange1hPct: null,
              priceChange6hPct: null,
              priceChange24hPct: null,
              gtScore: c.gtScore != null ? Number(c.gtScore) : null,
              lpAdjustedTop10Pct:
                c.lpAdjustedTop10Pct != null ? Number(c.lpAdjustedTop10Pct) : null,
              depthBudgetUsd: Number(c.depthBudgetUsd ?? 0),
              risk: (c.risk as DiscoverTokenRow["risk"]) ?? {
                verdict: "ADMIT",
                score: 85,
                flags: [],
              },
            }),
          );
          setTokens(mapped);
          setTokenTraces(json._xray ?? []);
          return;
        }

        const params = new URLSearchParams({ lane: targetLane });
        if (targetLane === "category" && cat?.id) params.set("category", cat.id);
        if (targetLane === "search" && q) params.set("q", q);

        const res = await fetch(`/api/cg/discover?${params.toString()}`);
        const json = await res.json();
        if (!res.ok) throw new Error(json.error || "Discovery feed unavailable.");
        setTokens(json.tokens ?? []);
        setTokenTraces(json._xray ?? []);
      } catch (e) {
        setTokensError(e instanceof Error ? e.message : "Discovery feed unavailable.");
      } finally {
        setTokensLoading(false);
      }
    },
    [],
  );

  useEffect(() => {
    const t = setTimeout(() => void loadTokens(lane, activeCategory, appliedQuery), 0);
    return () => clearTimeout(t);
  }, [lane, activeCategory, appliedQuery, loadTokens]);

  async function handleBunchMeta(meta: MetaRow) {
    setBunchingId(meta.id);
    try {
      const res = await fetch(
        `/api/cg/discover?lane=category&category=${encodeURIComponent(meta.id)}`,
      );
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Could not bunch meta.");
      const rows: DiscoverTokenRow[] = json.tokens ?? [];
      const eligible = rows
        .filter((r) => r.risk.verdict !== "REJECT" && r.liquidityUsd >= 15_000)
        .slice(0, 12);

      if (eligible.length === 0) {
        onNotify(`No liquid Solana constituents passed authority checks in ${meta.name}.`);
        return;
      }

      const ticker = meta.id
        .replace(/[^a-z0-9]/gi, "")
        .slice(0, 6)
        .toUpperCase() || "META";

      onBunchTokens(
        {
          name: `${meta.name} Index`,
          ticker,
          metaTag: meta.id,
        },
        eligible.map(toDraftItem),
      );
    } catch (e) {
      onNotify(e instanceof Error ? e.message : "Failed to bunch narrative.");
    } finally {
      setBunchingId(null);
    }
  }

  function handleBunchVisible() {
    const eligible = tokens
      .filter((t) => t.risk.verdict !== "REJECT" && t.liquidityUsd >= 15_000)
      .slice(0, 12);
    if (!eligible.length) {
      onNotify("No eligible constituents in the current table pass authority and liquidity gates.");
      return;
    }
    const label =
      lane === "search" && appliedQuery
        ? `${appliedQuery.toUpperCase()} Theme`
        : lane === "category" && activeCategory
          ? activeCategory.name
          : "Breakout Solana";
    const ticker = label.replace(/[^a-z0-9]/gi, "").slice(0, 6).toUpperCase() || "BUNCH";
    onBunchTokens(
      {
        name: `${label} Basket`,
        ticker,
        metaTag: lane === "category" && activeCategory ? activeCategory.id : lane,
      },
      eligible.map(toDraftItem),
    );
  }

  function submitSearch(e: React.FormEvent) {
    e.preventDefault();
    const q = searchInput.trim();
    if (!q) return;
    setAppliedQuery(q);
    setLane("search");
  }

  const topSurgeMeta = metas[0];

  return (
    <div className="lab-workspace">
      <div className="lab-hero-row">
        <div>
          <h1>
            <Chrome>Discover</Chrome> <Neon className="h1-punch">&amp; bunch metas</Neon>
          </h1>
          <p className="lab-lead">
            Spot surging on-chain narratives and breakout Solana runners via CoinGecko Analyst,
            screen out active mint/freeze traps, and bunch them into a capped basket in one click.
          </p>
        </div>
        {topSurgeMeta && (
          <HostBubble
            line={
              topSurgeMeta.liquidityGrade === "THIN"
                ? {
                    who: "porky",
                    text: `${topSurgeMeta.name} volume jumped ${topSurgeMeta.h6VolChangePct.toFixed(0)}% in 6h, but pool depth is ${formatCompactUsd(topSurgeMeta.reserveUsd)}. Respect the 2% cap.`,
                  }
                : {
                    who: "django",
                    text: `${topSurgeMeta.name} is moving — ${formatCompactUsd(topSurgeMeta.h24VolumeUsd)} 24h volume across pools. Bunch the whole wave.`,
                  }
            }
          />
        )}
      </div>

      {/* SECTION 0: FUN STARTER MEME PACKS (LIVE ON-CHAIN + 1-CLICK REMIX) */}
      <section className="lab-section" aria-label="Starter meme indexes">
        <div className="lab-section-bar">
          <div>
            <h2>Starter Meme Packs — Trade Live or Remix Yours</h2>
            <p className="lab-sub">
              Six live Solana meme baskets priced in real time by CoinGecko. Zap SOL in one click,
              or remix any pack into your own ticker and earn 60% creator fees.
            </p>
          </div>
        </div>

        <div className="starter-packs-grid">
          {STARTER_MEME_INDEXES.map((pack) => (
            <article key={pack.id} className="starter-pack-card">
              <div className="meta-card-top">
                <span className="meta-badge flagship-badge">
                  <Sparkles size={12} /> {pack.vibeBadge}
                </span>
                <button
                  type="button"
                  className="lab-icon-action"
                  title={`Copy shareable link for $${pack.symbol}`}
                  aria-label={`Copy shareable link for ${pack.name}`}
                  onClick={() => {
                    const link = buildVaultSharePermalink(window.location.origin, pack.symbol);
                    void navigator.clipboard.writeText(link);
                    setCopiedStarter(pack.id);
                    onNotify(`Copied share link for ${pack.name} ($${pack.symbol}).`);
                    setTimeout(() => setCopiedStarter(null), 2000);
                  }}
                >
                  {copiedStarter === pack.id ? <Check size={13} /> : <Share2 size={13} />}
                </button>
              </div>

              <h3>
                {pack.name} <span className="meta-symbol-pill">${pack.symbol}</span>
              </h3>
              <p className="meta-desc">{pack.tagline}</p>

              <div className="starter-token-strip">
                {pack.symbols.slice(0, 6).map((sym) => (
                  <span key={sym} className="starter-tok-chip">
                    {sym}
                  </span>
                ))}
                {pack.symbols.length > 6 && (
                  <span className="starter-tok-chip muted">+{pack.symbols.length - 6}</span>
                )}
              </div>

              <p className="starter-host-quip">
                <b>{pack.hostQuote.who === "django" ? "Django:" : "Porky:"}</b> &ldquo;
                {pack.hostQuote.text}&rdquo;
              </p>

              <div className="meta-actions">
                <button
                  type="button"
                  className="meta-btn-primary"
                  onClick={() => onTradeStarterSymbol(pack.symbol)}
                >
                  <Zap size={14} /> Zap / Trade
                </button>
                <button
                  type="button"
                  className="meta-btn-secondary"
                  onClick={() =>
                    pack.id === "cult20"
                      ? void onLoadCult20(true)
                      : void onLoadStarterPack(pack, true)
                  }
                >
                  <Layers size={14} /> Remix ({pack.symbols.length})
                </button>
              </div>
            </article>
          ))}
        </div>
      </section>

      {/* SECTION 1: LIVE META RADAR */}
      <section className={xray ? "lab-section xray-outline" : "lab-section"} aria-label="On-chain Meta Radar">
        <div className="lab-section-bar">
          <div>
            <h2>Live On-Chain Meta Radar</h2>
            <p className="lab-sub">
              Narrative clusters ranked by volume acceleration, pool depth, and 24h trades.
            </p>
          </div>
          <div className="lab-segmented" role="group" aria-label="Sort narratives">
            {(
              [
                ["heat", "Heat Score"],
                ["surge", "6h Surge"],
                ["volume", "24h Volume"],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                className={metaSort === key ? "active" : ""}
                onClick={() => setMetaSort(key)}
              >
                {label}
              </button>
            ))}
            <button
              type="button"
              className="lab-icon-action"
              onClick={() => void loadMetas(metaSort)}
              aria-label="Refresh narratives"
              title="Refresh narratives"
            >
              <RefreshCw size={14} />
            </button>
          </div>
        </div>

        <ApiXrayInspector active={xray} traces={metaTraces} label="Meta Radar (/onchain/categories)" />

        {metaError ? (
          <div className="lab-error" role="alert">
            <span>{metaError}</span>
            <button type="button" onClick={() => void loadMetas(metaSort)}>
              Retry
            </button>
          </div>
        ) : metaLoading ? (
          <div className="meta-grid" aria-busy="true">
            {Array.from({ length: 6 }).map((_, i) => (
              <div className="meta-card skeleton-card" key={i} />
            ))}
          </div>
        ) : (
          <div className="meta-grid">
            {/* Flagship CULT20 Anchor Card */}
            <article className="meta-card flagship">
              <div className="meta-card-top">
                <span className="meta-badge flagship-badge">
                  <Sparkles size={12} /> FLAGSHIP 20
                </span>
                <span className="meta-grade deep">53/64 ACCTS</span>
              </div>
              <h3>The Culture 20 (CULT20)</h3>
              <p className="meta-desc">
                Solana&apos;s 20 liquid meme heavyweights. 19 SPL + 1 Token-2022, capped √MCap
                (Eff N 16.18), single-tx atomic mint.
              </p>
              <div className="meta-stats">
                <div>
                  <span>Eff N</span>
                  <strong>16.18</strong>
                </div>
                <div>
                  <span>2% Depth Cap</span>
                  <strong>$118.7k</strong>
                </div>
                <div>
                  <span>Mint Auth</span>
                  <strong>0 Active</strong>
                </div>
              </div>
              <div className="meta-actions">
                <button
                  type="button"
                  className="meta-btn-secondary"
                  onClick={() => {
                    setLane("cult20");
                    setActiveCategory(null);
                  }}
                >
                  Inspect 20
                </button>
                <button
                  type="button"
                  className="meta-btn-primary"
                  onClick={() => void onLoadCult20(true)}
                >
                  <Layers size={14} /> Bunch CULT20
                </button>
              </div>
            </article>

            {metas.slice(0, 8).map((m) => (
              <article className="meta-card" key={m.id}>
                <div className="meta-card-top">
                  <span className={`meta-badge ${m.momentumLabel.toLowerCase()}`}>
                    <Flame size={12} /> HEAT {m.heatScore} · {m.momentumLabel}
                  </span>
                  <span className={`meta-grade ${m.liquidityGrade.toLowerCase()}`}>
                    {m.liquidityGrade} LIQ
                  </span>
                </div>
                <h3>{m.name}</h3>
                <p className="meta-desc">
                  {m.description
                    ? m.description.slice(0, 115) + (m.description.length > 115 ? "…" : "")
                    : `On-chain ${m.name} token cluster tracked across DEX pools.`}
                </p>
                <div className="meta-stats">
                  <div>
                    <span>6h Vol Δ</span>
                    <strong>
                      <PctCell value={m.h6VolChangePct} />
                    </strong>
                  </div>
                  <div>
                    <span>24h Vol</span>
                    <strong>{formatCompactUsd(m.h24VolumeUsd)}</strong>
                  </div>
                  <div>
                    <span>Pool Depth</span>
                    <strong>{formatCompactUsd(m.reserveUsd)}</strong>
                  </div>
                </div>
                <div className="meta-actions">
                  <button
                    type="button"
                    className="meta-btn-secondary"
                    onClick={() => {
                      setActiveCategory({ id: m.id, name: m.name });
                      setLane("category");
                    }}
                  >
                    Inspect Coins
                  </button>
                  <button
                    type="button"
                    className="meta-btn-primary"
                    disabled={bunchingId === m.id}
                    onClick={() => void handleBunchMeta(m)}
                  >
                    <Layers size={14} />
                    {bunchingId === m.id ? "Screening…" : "1-Click Bunch"}
                  </button>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      {/* SECTION 2: BREAKOUT SCREENER & THEME BUNCHER */}
      <section className={xray ? "lab-section xray-outline" : "lab-section"} aria-label="Solana Token Discovery Screener">
        <div className="lab-section-bar wrap">
          <div className="lab-segmented" role="tablist" aria-label="Discovery feeds">
            {(
              [
                ["megafilter", "Breakout Runners (6h)"],
                ["trending", "Trending Pools"],
                ["new", "Fresh Launches"],
                ["cult20", "CULT20 Audit"],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={lane === key}
                className={lane === key ? "active" : ""}
                onClick={() => {
                  setLane(key);
                  setActiveCategory(null);
                }}
              >
                {label}
              </button>
            ))}
            {lane === "category" && activeCategory && (
              <button type="button" className="active" role="tab" aria-selected={true}>
                Meta: {activeCategory.name}
              </button>
            )}
          </div>

          <form className="lab-search-form" onSubmit={submitSearch}>
            <div className="lab-search-box">
              <Search size={15} />
              <input
                type="search"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Type any theme or ticker (e.g. cat, ai, dog, trump)…"
                aria-label="Search Solana theme or token"
              />
            </div>
            <button type="submit" className="meta-btn-secondary">
              Search Theme
            </button>
            <button
              type="button"
              className="meta-btn-primary"
              onClick={handleBunchVisible}
              disabled={tokensLoading || tokens.length === 0}
            >
              <Layers size={14} /> Bunch Eligible
            </button>
          </form>
        </div>

        <ApiXrayInspector
          active={xray}
          traces={tokenTraces}
          label={`Solana Discovery (${lane})`}
        />

        {tokensError ? (
          <div className="lab-error" role="alert">
            <span>{tokensError}</span>
            <button
              type="button"
              onClick={() => void loadTokens(lane, activeCategory, appliedQuery)}
            >
              Retry
            </button>
          </div>
        ) : tokensLoading ? (
          <div className="lab-table-skeleton" aria-busy="true">
            {Array.from({ length: 8 }).map((_, i) => (
              <div className="skeleton-row" key={i} />
            ))}
          </div>
        ) : tokens.length === 0 ? (
          <div className="lab-empty">
            <p>
              No Solana pools with active liquidity matched that filter. Try another theme keyword
              or switch back to Breakout Runners.
            </p>
          </div>
        ) : (
          <div className="lab-table-wrap">
            <table className="lab-table">
              <thead>
                <tr>
                  <th>Token</th>
                  <th>Std</th>
                  <th className="num">Price</th>
                  <th className="num">1h / 6h / 24h</th>
                  <th className="num">MCap / FDV</th>
                  <th className="num">Pool Depth</th>
                  <th className="num">2% Cap</th>
                  <th>1h Flow</th>
                  <th>Ajey Gate</th>
                  <th className="num">Action</th>
                </tr>
              </thead>
              <tbody>
                {tokens.map((t) => {
                  const inTray = selectedMints.has(t.mint);
                  const trayFull = !inTray && draft.items.length >= MAX_BASKET_CONSTITUENTS;
                  const totalTx1h = (t.buys1h ?? 0) + (t.sells1h ?? 0);
                  const buyRatio = totalTx1h > 0 ? ((t.buys1h ?? 0) / totalTx1h) * 100 : 50;

                  return (
                    <tr key={t.mint} className={inTray ? "row-selected" : ""}>
                      <td>
                        <div className="tok-cell">
                          <span className="tok-avatar">
                            {t.imageUrl ? (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img
                                src={t.imageUrl}
                                alt=""
                                loading="lazy"
                                referrerPolicy="no-referrer"
                              />
                            ) : (
                              t.symbol.slice(0, 2).toUpperCase()
                            )}
                          </span>
                          <div>
                            <div className="tok-sym-row">
                              <strong>{t.symbol}</strong>
                              <a
                                href={`https://www.geckoterminal.com/solana/tokens/${t.mint}?utm_source=ajeymarkets&utm_medium=referral`}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="tok-ext"
                                aria-label={`View ${t.symbol} on GeckoTerminal`}
                                title="View on GeckoTerminal"
                              >
                                <ExternalLink size={12} />
                              </a>
                            </div>
                            <span className="tok-name">{t.name}</span>
                          </div>
                        </div>
                      </td>
                      <td>
                        <span
                          className={
                            t.standard === "token-2022" ? "std-pill t22" : "std-pill spl"
                          }
                        >
                          {t.standard === "token-2022" ? "T22" : "SPL"}
                        </span>
                      </td>
                      <td className="num">{formatTokenPrice(t.priceUsd)}</td>
                      <td className="num">
                        <div className="chg-stack">
                          <PctCell value={t.priceChange1hPct} />
                          <span className="chg-sep">/</span>
                          <PctCell value={t.priceChange6hPct} />
                          <span className="chg-sep">/</span>
                          <PctCell value={t.priceChange24hPct} />
                        </div>
                      </td>
                      <td className="num">
                        {formatCompactUsd(t.marketCapUsd ?? t.fdvUsd)}
                      </td>
                      <td className="num">{formatCompactUsd(t.liquidityUsd)}</td>
                      <td className="num">{formatCompactUsd(t.depthBudgetUsd)}</td>
                      <td>
                        {totalTx1h > 0 ? (
                          <div className="flow-cell" title={`${t.buys1h} buys / ${t.sells1h} sells`}>
                            <div className="flow-bar">
                              <span style={{ width: `${buyRatio}%` }} />
                            </div>
                            <small>
                              {t.buys1h}B / {t.sells1h}S
                            </small>
                          </div>
                        ) : (
                          <span className="lab-muted">—</span>
                        )}
                      </td>
                      <td>
                        <span
                          className={`verdict-pill ${t.risk.verdict.toLowerCase()}`}
                          title={
                            t.risk.flags.length
                              ? t.risk.flags.join(" · ")
                              : "Passed authority & liquidity checks"
                          }
                        >
                          {t.risk.verdict === "ADMIT" ? (
                            <ShieldCheck size={12} />
                          ) : (
                            <ShieldAlert size={12} />
                          )}
                          {t.risk.verdict}
                        </span>
                      </td>
                      <td className="num">
                        <button
                          type="button"
                          className={inTray ? "add-btn added" : "add-btn"}
                          disabled={trayFull || t.risk.verdict === "REJECT"}
                          onClick={() => onToggleToken(toDraftItem(t))}
                        >
                          {inTray ? (
                            <>
                              <Check size={13} /> In Tray
                            </>
                          ) : (
                            <>
                              <Plus size={13} /> Bunch
                            </>
                          )}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        <CoinGeckoAttribution mode="both" />
      </section>
    </div>
  );
}
