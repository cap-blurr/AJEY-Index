"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowUpRight,
  ArrowRight,
  RefreshCw,
  Search,
  Download,
  ChevronLeft,
  ChevronRight,
  Activity,
  Layers,
  ExternalLink,
} from "lucide-react";
import type { MarketOverview } from "@/lib/markets/service";
import type { MarketToken } from "@/lib/markets/engine";
import type { FuturesData, OptionsData } from "@/lib/markets/derivatives";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";

type Tab = "Indexes" | "ETFs" | "Futures" | "Options" | "Tokens";
const tabs: Tab[] = ["Indexes", "ETFs", "Futures", "Options", "Tokens"];
const fmt = (n: number | null | undefined, d = 2) =>
  n == null
    ? "—"
    : new Intl.NumberFormat("en-US", {
        maximumFractionDigits: d,
        minimumFractionDigits: d,
      }).format(n);
const usd = (n: number | null | undefined) =>
  n == null
    ? "—"
    : new Intl.NumberFormat("en-US", {
        style: "currency",
        currency: "USD",
        maximumSignificantDigits: 6,
      }).format(n);
const compact = (n: number) =>
  new Intl.NumberFormat("en-US", {
    notation: "compact",
    maximumFractionDigits: 1,
  }).format(n);
const date = (s: string | number) =>
  new Date(s).toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
const swapLink = (mint: string) => `https://jup.ag/swap/USDC-${mint}`;
function Change({
  n,
  label,
}: {
  n: number | null | undefined;
  label?: string;
}) {
  return (
    <span className={n == null ? "muted" : n >= 0 ? "positive" : "negative"}>
      {n == null ? "—" : `${n >= 0 ? "+" : ""}${fmt(n)}%`}
      {label && <small> {label}</small>}
    </span>
  );
}
function TokenIcon({ token }: { token: Pick<MarketToken, "icon" | "symbol"> }) {
  const [failed, setFailed] = useState(false);
  return (
    <span className="market-token-icon">
      {token.icon?.startsWith("https://") && !failed ? (
        // Token artwork comes from many issuers; do not proxy arbitrary image hosts.
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={token.icon}
          alt=""
          loading="lazy"
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
        />
      ) : (
        token.symbol.slice(0, 2)
      )}
    </span>
  );
}
function IndexChart({
  data,
  id,
  level,
}: {
  data: MarketOverview;
  id: string;
  level: number | null;
}) {
  const points = data.history.map((h) => ({
    at: Date.parse(h.at),
    v: h.levels[id],
  }));
  if (level !== null) points.push({ at: Date.parse(data.fetchedAt), v: level });
  const valid = points.filter((p) => p.v !== null && p.v !== undefined);
  if (valid.length < 2)
    return (
      <div className="market-chart-empty">
        Recording the first index observations.
        <br />
        <small>No simulated price history.</small>
      </div>
    );
  const values = valid.map((p) => p.v!);
  const lo = Math.min(...values),
    hi = Math.max(...values);
  const span = hi - lo || 1;
  const start = points[0].at,
    end = points.at(-1)!.at;
  const path = points
    .map((p, i) => {
      if (p.v == null) return "";
      const x = 18 + ((p.at - start) / (end - start || 1)) * 964,
        y = 120 - ((p.v - lo) / span) * 90;
      const s = `${i > 0 && points[i - 1].v != null ? "L" : "M"}${x},${y}`;
      return s;
    })
    .join(" ");
  return (
    <div className="market-chart">
      <div className="chart-labels">
        <span>{fmt(hi)} points</span>
        <span>RECORDED OBSERVATIONS · SINCE LAUNCH</span>
      </div>
      <svg
        viewBox="0 0 1000 145"
        role="img"
        aria-label="Observed index levels since launch"
        preserveAspectRatio="none"
      >
        <path
          d="M18,30 H982 M18,75 H982 M18,120 H982"
          stroke="var(--border)"
          strokeDasharray="3 5"
        />
        <path
          d={path}
          fill="none"
          stroke="var(--cyan)"
          strokeWidth="2"
          vectorEffect="non-scaling-stroke"
        />
      </svg>
      <div className="chart-labels">
        <span>{date(start)}</span>
        <span>{date(end)}</span>
      </div>
    </div>
  );
}
function download(data: unknown, name: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(
    new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }),
  );
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

export default function MarketTerminal({
  onChain,
  onPools,
}: {
  onChain: () => void;
  onPools: () => void;
}) {
  const quoteSequence = useRef(0);
  const [tab, setTab] = useState<Tab>("Indexes");
  const [data, setData] = useState<MarketOverview | null>(null),
    [error, setError] = useState(""),
    [loading, setLoading] = useState(false);
  const [indexId, setIndexId] = useState("aj500"),
    [query, setQuery] = useState(""),
    [page, setPage] = useState(0),
    [method, setMethod] = useState(false);
  const [token, setToken] = useState<MarketToken | null>(null),
    [amount, setAmount] = useState("100"),
    [quote, setQuote] = useState<{
      outAmount: string;
      decimals: number;
      router: string;
      quotedAt: string;
      feeBps?: number;
    } | null>(null),
    [quoteError, setQuoteError] = useState(""),
    [quoting, setQuoting] = useState(false);
  const [futures, setFutures] = useState<FuturesData | null>(null),
    [options, setOptions] = useState<OptionsData | null>(null),
    [derivativeError, setDerivativeError] = useState(""),
    [expiry, setExpiry] = useState(0),
    [clock, setClock] = useState(0);
  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const r = await fetch("/api/markets");
      const body = await r.json();
      if (!r.ok) throw new Error(body.error);
      setClock(Date.now());
      setData(body);
      setError("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Market data unavailable");
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => {
    const initial = setTimeout(() => void refresh(), 0);
    const interval = setInterval(() => {
      setClock(Date.now());
      if (document.visibilityState === "visible") void refresh();
    }, 60_000);
    const tick = setInterval(() => setClock(Date.now()), 15_000);
    return () => {
      clearTimeout(initial);
      clearInterval(interval);
      clearInterval(tick);
    };
  }, [refresh]);
  useEffect(() => {
    if (tab !== "Futures" && tab !== "Options") return;
    let cancelled = false;
    const load = async () => {
      try {
        const r = await fetch(`/api/derivatives?kind=${tab.toLowerCase()}`);
        const body = await r.json();
        if (!r.ok) throw new Error(body.error);
        if (!cancelled) {
          if (tab === "Futures") setFutures(body);
          else setOptions(body);
          setDerivativeError("");
        }
      } catch (e) {
        if (!cancelled)
          setDerivativeError(
            e instanceof Error ? e.message : "Venue unavailable",
          );
      }
    };
    void load();
    const id = setInterval(() => {
      if (document.visibilityState === "visible") void load();
    }, 30_000);
    return () => {
      cancelled = true;
      clearInterval(id);
    };
  }, [tab]);
  const index = data?.indexes.find((i) => i.id === indexId) ?? data?.indexes[0];
  const currentTime = clock;
  const lastObservation = index
    ? [...(data?.history ?? [])]
        .reverse()
        .find((h) => h.levels[index.id] != null)
    : undefined;
  const stale =
    !!data && (!!error || currentTime - Date.parse(data.fetchedAt) > 120_000);
  const rows = useMemo(() => {
    const holdings = new Map(index?.holdings.map((h) => [h.mint, h]) ?? []);
    const items =
      tab === "Indexes"
        ? (index?.holdings.map(
            (h) =>
              h.token ?? {
                id: h.mint,
                symbol: h.symbol,
                name: h.name,
                usdPrice: 0,
                mcap: 0,
                liquidity: 0,
                decimals: 0,
                isVerified: false,
                tags: [],
                updatedAt: "1970-01-01T00:00:00.000Z",
                stats24h: {},
                audit: {},
              },
          ) ?? [])
        : (data?.tokens ?? []);
    return items
      .filter((t) =>
        `${t.symbol} ${t.name} ${t.id}`
          .toLowerCase()
          .includes(query.toLowerCase()),
      )
      .map((t) => ({ t, h: holdings.get(t.id) }));
  }, [data, index, query, tab]);
  const pages = Math.max(1, Math.ceil(rows.length / 20));
  const visiblePage = Math.min(page, pages - 1);
  const expiries = [...new Set(options?.markets.map((m) => m.expiry) ?? [])];
  const selectedExpiry = expiries.includes(expiry) ? expiry : expiries[0];
  const chain = (() => {
    const map = new Map<
      number,
      {
        strike: number;
        call?: OptionsData["markets"][number];
        put?: OptionsData["markets"][number];
      }
    >();
    for (const row of options?.markets ?? []) {
      if (row.expiry !== selectedExpiry) continue;
      const pair = map.get(row.strike) ?? { strike: row.strike };
      pair[row.type] = row;
      map.set(row.strike, pair);
    }
    return [...map.values()].sort((a, b) => a.strike - b.strike);
  })();
  function selectTab(next: Tab) {
    setTab(next);
    setQuery("");
    setPage(0);
    setDerivativeError("");
  }
  function openToken(next: MarketToken) {
    quoteSequence.current++;
    setQuoting(false);
    setToken(next);
    setQuote(null);
    setQuoteError("");
    setAmount("100");
  }
  async function getQuote() {
    if (!token) return;
    const sequence = ++quoteSequence.current;
    setQuoting(true);
    setQuote(null);
    setQuoteError("");
    try {
      const r = await fetch(
        `/api/quote?${new URLSearchParams({ mint: token.id, amount })}`,
      );
      const q = await r.json();
      if (!r.ok) throw new Error(q.error);
      if (sequence === quoteSequence.current) setQuote(q);
    } catch (e) {
      if (sequence === quoteSequence.current)
        setQuoteError(e instanceof Error ? e.message : "Quote unavailable");
    } finally {
      if (sequence === quoteSequence.current) setQuoting(false);
    }
  }
  return (
    <div className="market-terminal">
      <section className="hero market-hero">
        <div className="hero-content">
          <div className="eyebrow">
            <span className="tiny-star">✳</span> THE INTERNET HAS AN INDEX.
          </div>
          <h1>
            All the culture.
            <br />
            <span>One conviction.</span>
          </h1>
          <p>
            Meet AJ 500. A rules-based view of Solana memes.
            <br />
            Real tokens. Transparent weights. Less guesswork.
          </p>
          <div className="hero-buttons">
            <a
              className="primary"
              href="#market-board"
              onClick={() => selectTab("Indexes")}
            >
              Explore AJ 500 <ArrowUpRight size={17} />
            </a>
            <button className="text-button" onClick={() => setMethod(true)}>
              Read the methodology <ArrowRight size={16} />
            </button>
          </div>
          <div className="hero-powered">
            <span>
              ON <b className="solana-logo">≋</b> <b>Solana</b>
            </span>
            <span className="powered-divider" />
            <span>
              DATA <b>Jupiter</b> + <b>Meteora</b>
            </span>
          </div>
        </div>
        <div className="hero-art" aria-hidden="true">
          <div className="star s1">✦</div>
          <div className="star s2">+</div>
          <div className="orbit orbit-one" />
          <div className="sun" />
          <div className="grid-floor" />
          <div className="art-logo">AJEY</div>
          <div className="art-sub">THE MARKET IS A MEME.</div>
          <div className="float-token token-one">🐕</div>
          <div className="float-token token-two">😺</div>
          <div className="art-coordinate">
            AJ 500 / SOLANA / INTERNET CULTURE
          </div>
        </div>
      </section>
      <div className="market-tape">
        <span>
          <i className={stale ? "stale-dot" : "live-dot"} />
          {data ? (stale ? "DATA DELAYED" : "MARKET DATA") : "CONNECTING"}
        </span>
        {data?.tokens
          .filter((t) => currentTime - Date.parse(t.updatedAt) <= 900000)
          .slice(0, 5)
          .map((t) => (
            <button key={t.id} onClick={() => openToken(t)}>
              <b>{t.symbol}</b>
              <span>{usd(t.usdPrice)}</span>
              <Change n={t.stats24h.priceChange} />
            </button>
          ))}
      </div>
      <section id="market-board" className="market-board">
        <div className="market-tabs" role="tablist" aria-label="Market type">
          {tabs.map((t) => (
            <button
              role="tab"
              aria-selected={tab === t}
              key={t}
              className={tab === t ? "selected" : ""}
              onClick={() => selectTab(t)}
            >
              {t}
              {t === "Indexes" && <span>03</span>}
              {t === "Futures" && <small>PERPS</small>}
            </button>
          ))}
          <button
            className="market-refresh"
            aria-label="Refresh market data"
            onClick={() => void refresh()}
            disabled={loading}
          >
            <RefreshCw size={15} className={loading ? "spin" : ""} />
          </button>
        </div>
        {error && (
          <div className="market-alert" role="alert">
            {error}.{" "}
            {data
              ? "Last received data is shown; prices may be stale."
              : "No sample prices are substituted."}
            <button onClick={() => void refresh()}>Retry</button>
          </div>
        )}
        {!data && !error && (
          <div className="market-loading">
            <Activity size={24} />
            <h3>Reading the market.</h3>
            <p>Fetching tokens, prices and the published index composition.</p>
          </div>
        )}
        {data && tab === "Indexes" && index && (
          <>
            <div className="market-index-picker">
              {data.indexes.map((i, n) => (
                <button
                  key={i.id}
                  className={index.id === i.id ? "selected" : ""}
                  onClick={() => {
                    setIndexId(i.id);
                    setPage(0);
                    setQuery("");
                  }}
                >
                  <span className="market-index-monogram">
                    {n === 0 ? "500" : n === 1 ? "20" : "↗"}
                  </span>
                  <span>
                    <b>{i.name}</b>
                    <small>
                      {i.holdings.length} constituents · {i.ticker}
                    </small>
                  </span>
                  <ArrowUpRight size={18} />
                </button>
              ))}
            </div>
            <div className="market-index-body">
              <div className="index-overview">
                <div>
                  <div className="eyebrow">
                    {index.ticker}{" "}
                    <span className="outline-tag">REFERENCE INDEX</span>
                  </div>
                  <h2>{index.name}</h2>
                  <p>{index.description}</p>
                  <div className="index-level">
                    {fmt(
                      stale || index.level === null
                        ? lastObservation?.levels[index.id]
                        : index.level,
                    )}
                    <small>
                      {stale || index.level === null
                        ? "LAST COMPLETE OBSERVATION"
                        : "INDEX POINTS"}
                    </small>
                  </div>
                  {(stale || index.level === null) && lastObservation && (
                    <p className="market-source">
                      Recorded {date(lastObservation.at)} · current level
                      withheld
                    </p>
                  )}
                  <Change
                    n={stale ? null : index.sinceInception}
                    label="since inception"
                  />
                </div>
                <div className="index-facts">
                  <div>
                    <span>Constituents / target</span>
                    <b>
                      {index.holdings.length} <em>/ {index.target}</em>
                    </b>
                  </div>
                  <div>
                    <span>Weighting at rebalance</span>
                    <b>Equal weight</b>
                  </div>
                  <div>
                    <span>Rebalance</span>
                    <b>Monthly · UTC</b>
                  </div>
                  <div>
                    <span>First observation</span>
                    <b>{date(index.inceptionAt)}</b>
                  </div>
                  <div>
                    <span>Receipt token</span>
                    <button onClick={onChain}>
                      Not issued <ArrowUpRight size={13} />
                    </button>
                  </div>
                </div>
              </div>
              {index.missing > 0 && (
                <div className="market-alert">
                  {index.missing} constituent prices are missing or older than
                  15 minutes. The index level is withheld until full pricing
                  coverage returns.
                </div>
              )}
              <IndexChart
                data={data}
                id={index.id}
                level={stale ? null : index.level}
              />
              <div className="market-disclosure">
                <InfoDot />
                <p>
                  AJ 500 targets up to 500 qualifying memes.{" "}
                  {index.holdings.length} passed at this rebalance. This is a
                  published price index; it has no funded vault, issued receipt
                  or ETF listing yet.
                </p>
                <button onClick={() => setMethod(true)}>
                  Methodology <ArrowUpRight size={14} />
                </button>
              </div>
            </div>
          </>
        )}
        {data && (tab === "Indexes" || tab === "Tokens") && (
          <div className="market-table-section">
            <div className="market-table-heading">
              <div>
                <span className="eyebrow">
                  {tab === "Indexes"
                    ? "INSIDE THE BASKET"
                    : "THE TOKEN UNIVERSE"}
                </span>
                <h3>
                  {tab === "Indexes"
                    ? "Every meme. Every weight."
                    : "Real tokens, real liquidity."}
                  <span className="count">{rows.length}</span>
                </h3>
              </div>
              <div className="market-table-controls">
                <label className="search">
                  <Search size={15} />
                  <input
                    aria-label="Search market tokens"
                    placeholder="Name, symbol or mint"
                    value={query}
                    onChange={(e) => {
                      setQuery(e.target.value);
                      setPage(0);
                    }}
                  />
                </label>
                <button
                  className="secondary"
                  onClick={() =>
                    download(
                      tab === "Indexes" ? index : rows.map((r) => r.t),
                      `${index?.ticker ?? "tokens"}-${data.fetchedAt.slice(0, 10)}.json`,
                    )
                  }
                >
                  <Download size={14} /> Export
                </button>
              </div>
            </div>
            <div className="market-table-scroll">
              <table className="market-table">
                <thead>
                  <tr>
                    <th>#</th>
                    <th>Token</th>
                    <th>Price</th>
                    <th>24h</th>
                    <th>Market cap</th>
                    <th>Liquidity</th>
                    {tab === "Indexes" && <th>Rebalance weight</th>}
                    <th>Trade</th>
                  </tr>
                </thead>
                <tbody>
                  {rows
                    .slice(visiblePage * 20, visiblePage * 20 + 20)
                    .map(({ t, h }, n) => {
                      const old =
                        stale || currentTime - Date.parse(t.updatedAt) > 900000;
                      return (
                        <tr key={t.id}>
                          <td>{visiblePage * 20 + n + 1}</td>
                          <td>
                            <button
                              className="market-token-name"
                              onClick={() => openToken(t)}
                            >
                              <TokenIcon token={t} />
                              <span>
                                <b>{t.symbol}</b>
                                <small>{t.name}</small>
                              </span>
                            </button>
                          </td>
                          <td>
                            {old ? (
                              <span className="muted">Stale</span>
                            ) : (
                              usd(t.usdPrice)
                            )}
                          </td>
                          <td>
                            <Change n={old ? null : t.stats24h.priceChange} />
                          </td>
                          <td>${compact(t.mcap)}</td>
                          <td>${compact(t.liquidity)}</td>
                          {tab === "Indexes" && (
                            <td>
                              {h?.rebalanceWeight == null
                                ? "—"
                                : `${fmt(h.rebalanceWeight * 100)}%`}
                            </td>
                          )}
                          <td>
                            <button
                              className="market-trade"
                              onClick={() => openToken(t)}
                            >
                              Quote <ArrowUpRight size={13} />
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                </tbody>
              </table>
            </div>
            {rows.length === 0 && (
              <div className="empty">No tokens match that name or mint.</div>
            )}
            <div className="market-pagination">
              <span>
                {rows.length ? visiblePage * 20 + 1 : 0}–
                {Math.min((visiblePage + 1) * 20, rows.length)} of {rows.length}
              </span>
              <button
                aria-label="Previous token page"
                disabled={visiblePage === 0}
                onClick={() => setPage((p) => p - 1)}
              >
                <ChevronLeft size={16} />
              </button>
              <span>
                {visiblePage + 1} / {pages}
              </span>
              <button
                aria-label="Next token page"
                disabled={visiblePage === pages - 1}
                onClick={() => setPage((p) => p + 1)}
              >
                <ChevronRight size={16} />
              </button>
            </div>
          </div>
        )}
        {data && tab === "ETFs" && (
          <>
            <div className="market-section-intro">
              <div className="eyebrow">WALL STREET, MEET YOUR WALLET.</div>
              <h2>ETF exposure. On Solana.</h2>
              <p>
                Tokenized trackers for broad markets, tech, gold and treasuries.
                Prices below are the Solana tokens, not the underlying ETF NAV.
              </p>
            </div>
            <div className="etf-grid">
              {data.etfs.map((t) => (
                <article className="etf-card" key={t.id}>
                  <div className="etf-top">
                    <TokenIcon token={t} />
                    <span className="outline-tag">xSTOCKS</span>
                  </div>
                  <h3>{t.symbol}</h3>
                  <p>{t.name}</p>
                  <strong>
                    {t.stale || stale ? "Stale quote" : usd(t.usdPrice)}
                  </strong>
                  <Change
                    n={t.stale || stale ? null : t.stats24h.priceChange}
                    label="24h"
                  />
                  <div className="etf-liquidity">
                    Solana liquidity <b>${compact(t.liquidity)}</b>
                  </div>
                  <button className="secondary" onClick={() => openToken(t)}>
                    View token & quote <ArrowUpRight size={15} />
                  </button>
                </article>
              ))}
            </div>
            <div className="market-disclosure">
              <InfoDot />
              <p>
                xStocks are third-party tokenized products. Issuer terms,
                transfer controls and regional eligibility apply. AJ 500 is
                separate and is not a regulated ETF.
              </p>
              <a href="https://xstocks.com" target="_blank" rel="noreferrer">
                Issuer details <ExternalLink size={14} />
              </a>
            </div>
          </>
        )}
        {tab === "Futures" && (
          <>
            <div className="market-section-intro">
              <div className="eyebrow">
                LONG THE CONVICTION. SHORT THE NOISE.
              </div>
              <h2>Perpetual futures.</h2>
              <p>
                Live Jupiter markets on Solana. Review collateral, leverage and
                liquidation prices on Jupiter before signing.
              </p>
            </div>
            {derivativeError && (
              <div className="market-alert" role="alert">
                {derivativeError}
              </div>
            )}
            {!futures && !derivativeError && (
              <div className="market-loading">Loading Jupiter perpetuals…</div>
            )}
            <div className="perps-grid">
              {futures?.markets.map((m) => (
                <article className="perps-card" key={m.asset}>
                  <span className="outline-tag">JUPITER · PERPETUAL</span>
                  <h3>
                    {m.asset}
                    <span> / USD</span>
                  </h3>
                  <strong>
                    {currentTime - Date.parse(futures.fetchedAt) > 90000
                      ? "Stale"
                      : usd(m.price)}
                  </strong>
                  <Change n={m.priceChange24H} label="24h" />
                  <dl>
                    <div>
                      <dt>24h high</dt>
                      <dd>{usd(m.priceHigh24H)}</dd>
                    </div>
                    <div>
                      <dt>24h low</dt>
                      <dd>{usd(m.priceLow24H)}</dd>
                    </div>
                    <div>
                      <dt>24h volume</dt>
                      <dd>${compact(m.volume)}</dd>
                    </div>
                  </dl>
                  <a
                    className="primary"
                    href="https://jup.ag/perps"
                    target="_blank"
                    rel="noreferrer"
                  >
                    Trade on Jupiter <ArrowUpRight size={15} />
                  </a>
                </article>
              ))}
            </div>
            {!!futures?.unavailable.length && (
              <div className="market-alert">
                Unavailable markets: {futures.unavailable.join(", ")}. No
                indicative prices substituted.
              </div>
            )}
            <div className="market-disclosure">
              <InfoDot />
              <p>
                These are SOL, BTC and ETH markets. AJ 500 futures are not
                listed. A meme index needs an independent settlement oracle and
                market liquidity before a perpetual can launch.
              </p>
            </div>
            {futures && (
              <p className="market-source">
                Jupiter Perpetuals · received {date(futures.fetchedAt)} ·
                refreshes every 30 seconds
              </p>
            )}
          </>
        )}
        {tab === "Options" && (
          <>
            <div className="market-section-intro">
              <div className="eyebrow">
                DEFINED PREMIUM. DIFFERENT POSSIBILITIES.
              </div>
              <h2>The SOL options chain.</h2>
              <p>
                Actual Deribit calls and puts, quoted in USDC. External
                centralized venue; these contracts do not settle in your Solana
                wallet.
              </p>
            </div>
            {derivativeError && (
              <div className="market-alert" role="alert">
                {derivativeError}
              </div>
            )}
            {!options && !derivativeError && (
              <div className="market-loading">Loading listed SOL options…</div>
            )}
            {options && (
              <>
                <div className="option-toolbar">
                  <label>
                    Expiry{" "}
                    <select
                      aria-label="Options expiry"
                      value={selectedExpiry ?? ""}
                      onChange={(e) => setExpiry(Number(e.target.value))}
                    >
                      {expiries.map((e) => (
                        <option key={e} value={e}>
                          {new Date(e).toLocaleDateString(undefined, {
                            day: "numeric",
                            month: "short",
                            year: "numeric",
                          })}
                        </option>
                      ))}
                    </select>
                  </label>
                  <span>Premiums in USDC · IV annualized · OI in SOL</span>
                  <a
                    className="secondary"
                    href="https://www.deribit.com"
                    target="_blank"
                    rel="noreferrer"
                  >
                    Open Deribit <ExternalLink size={13} />
                  </a>
                </div>
                <div className="market-table-scroll">
                  <table className="market-table option-chain">
                    <thead>
                      <tr>
                        <th colSpan={4} className="positive">
                          CALLS
                        </th>
                        <th rowSpan={2}>STRIKE</th>
                        <th colSpan={4} className="negative">
                          PUTS
                        </th>
                      </tr>
                      <tr>
                        <th>IV</th>
                        <th>OI</th>
                        <th>Bid</th>
                        <th>Ask</th>
                        <th>Bid</th>
                        <th>Ask</th>
                        <th>OI</th>
                        <th>IV</th>
                      </tr>
                    </thead>
                    <tbody>
                      {chain.map((row) => {
                        const c = row.call,
                          p = row.put;
                        const staleC =
                            !c || currentTime - c.creation_timestamp > 90000,
                          staleP =
                            !p || currentTime - p.creation_timestamp > 90000;
                        return (
                          <tr key={row.strike}>
                            <td>{staleC ? "—" : fmt(c?.mark_iv, 1) + "%"}</td>
                            <td>{staleC ? "—" : fmt(c?.open_interest, 0)}</td>
                            <td className="positive">
                              {staleC ? "—" : fmt(c?.bid_price, 4)}
                            </td>
                            <td>{staleC ? "—" : fmt(c?.ask_price, 4)}</td>
                            <td className="option-strike">{usd(row.strike)}</td>
                            <td className="positive">
                              {staleP ? "—" : fmt(p?.bid_price, 4)}
                            </td>
                            <td>{staleP ? "—" : fmt(p?.ask_price, 4)}</td>
                            <td>{staleP ? "—" : fmt(p?.open_interest, 0)}</td>
                            <td>{staleP ? "—" : fmt(p?.mark_iv, 1) + "%"}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
                {!chain.length && (
                  <div className="empty">
                    No active SOL option instruments were returned.
                  </div>
                )}
                <p className="market-source">
                  Deribit public order book summaries · received{" "}
                  {date(options.fetchedAt)} · a dash means no quote, missing
                  data or a quote older than 90 seconds.
                </p>
              </>
            )}
            <div className="market-disclosure">
              <InfoDot />
              <p>
                AJ 500 options are not listed. The chain above is SOL exposure,
                not a hedge that tracks the meme basket exactly. Deribit account
                and eligibility requirements apply.
              </p>
            </div>
          </>
        )}
        {data && (
          <div className="market-status">
            <span>
              <i className={stale ? "stale-dot" : "live-dot"} />
              {data.source} · received {date(data.fetchedAt)}
            </span>
            <span>
              {data.universeCount.toLocaleString()} priced tokens ·{" "}
              {data.eligibleCount} eligible memes
            </span>
          </div>
        )}
      </section>
      <section className="market-bottom">
        <div>
          <Layers size={24} />
          <h3>Culture needs liquidity.</h3>
          <p>Inspect actual Meteora pools, TVL and volume behind the market.</p>
          <button className="text-button" onClick={onPools}>
            Explore Meteora <ArrowUpRight size={16} />
          </button>
        </div>
        <div>
          <Activity size={24} />
          <h3>Know what you own.</h3>
          <p>
            Live market data is separate from custody. Track the index now;
            inspect receipt-token deployment status on-chain.
          </p>
          <button className="text-button" onClick={onChain}>
            View protocol status <ArrowUpRight size={16} />
          </button>
        </div>
      </section>
      <Dialog open={method} onOpenChange={setMethod}>
        <DialogContent className="market-modal">
          <DialogTitle>AJ 500 methodology</DialogTitle>
          <p>
            A published, reproducible price index for the Solana meme market.
            Version ajey-meme-v1.
          </p>
          <ol>
            <li>
              <b>Discover:</b> Jupiter’s verified token universe, classified
              with the provider’s meme tag. Verification is not a safety
              guarantee.
            </li>
            <li>
              <b>Qualify:</b> at least $100,000 market cap and $25,000
              liquidity; disabled mint and freeze authorities; a price updated
              within 15 minutes.
            </li>
            <li>
              <b>Select:</b> rank by reported market cap, with mint address
              breaking ties. AJ 500 takes up to 500; Culture 20 takes 20; Next
              Up takes up to 100 below $100m.
            </li>
            <li>
              <b>Weight:</b> equal dollar weights at inception and rebalance.
              Quantities stay fixed between monthly UTC rebalances. Weights
              drift as prices move.
            </li>
            <li>
              <b>Measure:</b> base 1,000 points at launch. Level equals the sum
              of fixed quantities × current prices. No backfilled performance,
              dividends, trading fees or slippage.
            </li>
            <li>
              <b>Process:</b> Station records observations hourly as
              downloadable artifacts and checks for a new calendar month.
              Publishing a new composition requires a release. Rebalances
              preserve the preceding index level. Missing prices block valuation
              and rebalancing.
            </li>
          </ol>
          <p>
            <b>Coverage:</b> fewer than 500 qualifying tokens means fewer
            constituents, visibly reported. Discovery below 1,000 priced tokens
            or fewer than 50 eligible memes halts publication. Delisted assets
            are not silently removed mid-month.
          </p>
          {data && (
            <p className="market-source">
              Last processed: {date(data.processedAt)}
              <br />
              {data.publication}
              {data.processorDelayed ? " · publication delayed" : ""}
            </p>
          )}
          <button
            className="secondary"
            onClick={() =>
              data &&
              download(
                {
                  methodology: data.methodology,
                  indexes: data.indexes,
                  history: data.history,
                },
                "ajey-methodology-and-composition.json",
              )
            }
            disabled={!data}
          >
            Export composition <Download size={14} />
          </button>
        </DialogContent>
      </Dialog>
      <Dialog
        open={!!token}
        onOpenChange={(open) => {
          if (!open) {
            quoteSequence.current++;
            setToken(null);
          }
        }}
      >
        <DialogContent className="market-modal token-modal">
          <DialogTitle>
            {token?.name} <span className="muted">{token?.symbol}</span>
          </DialogTitle>
          {token && (
            <>
              <div className="token-modal-price">
                <TokenIcon token={token} />
                <strong>
                  {currentTime - Date.parse(token.updatedAt) > 900000
                    ? "Stale price"
                    : usd(token.usdPrice)}
                </strong>
                <Change n={token.stats24h.priceChange} />
              </div>
              <div className="mint-display">
                <span>SOLANA MINT</span>
                <a
                  href={`https://solscan.io/token/${token.id}`}
                  target="_blank"
                  rel="noreferrer"
                >
                  {token.id}
                  <ExternalLink size={13} />
                </a>
              </div>
              <p className="market-source">
                Price updated {date(token.updatedAt)} · Jupiter Tokens V2
              </p>
              <div className="quote-box">
                <label htmlFor="quote-amount">
                  Preview a spot swap <span>USDC → {token.symbol}</span>
                </label>
                <div className="quote-input">
                  <input
                    id="quote-amount"
                    inputMode="decimal"
                    value={amount}
                    onChange={(e) => {
                      quoteSequence.current++;
                      setQuoting(false);
                      setAmount(e.target.value);
                      setQuote(null);
                    }}
                  />
                  <b>USDC</b>
                </div>
                <button
                  className="secondary"
                  disabled={quoting}
                  onClick={() => void getQuote()}
                >
                  {quoting ? "Finding a route…" : "Get Jupiter quote"}
                  <ArrowRight size={15} />
                </button>
                {quoteError && (
                  <p className="negative" role="alert">
                    {quoteError}
                  </p>
                )}
                {quote && (
                  <div className="quote-result">
                    <small>INDICATIVE OUTPUT</small>
                    <strong>
                      {fmt(
                        Number(quote.outAmount) / 10 ** quote.decimals,
                        Math.min(quote.decimals, 6),
                      )}{" "}
                      {token.symbol}
                    </strong>
                    <span>
                      Router: {quote.router} · {date(quote.quotedAt)}
                    </span>
                    <p>
                      A fresh executable quote is required on Jupiter. This
                      preview submits no trade.
                    </p>
                  </div>
                )}
              </div>
              <a
                className="primary"
                href={swapLink(token.id)}
                target="_blank"
                rel="noreferrer"
              >
                Review & trade on Jupiter <ArrowUpRight size={16} />
              </a>
              <p className="market-source">
                A single-token swap does not mint an AJ 500 receipt. Review the
                mint, route, fees and slippage before signing.
              </p>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
function InfoDot() {
  return <span className="info-dot">i</span>;
}
