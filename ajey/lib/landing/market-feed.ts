// Shapes index data for the landing page. Pure functions only: no React, no fetch.

export type TickerRow = { symbol: string; price: number | null; change24h: number | null };
export type TopHolding = TickerRow & { weight: number };
export type IndexSummary = { id: string; name: string; ticker: string; count: number };
export type LogoItem = { symbol: string; icon: string | null };
export type LandingFeed = {
  aj500Count: number;
  indexes: IndexSummary[];
  ticker: TickerRow[];
  top: TopHolding[];
  logos: LogoItem[];
};

type SnapshotHolding = { symbol: string; units: number; referencePrice: number };
export type SnapshotLike = {
  indexes: { id: string; name: string; ticker: string; holdings: SnapshotHolding[] }[];
};

type Ranked = { symbol: string; weight: number; price: number | null; change24h: number | null; icon: string | null };

const AJ500 = "aj500";
const SYMBOL_MAX = 12;
const TOP = 5;

export function displaySymbol(symbol: string): string {
  const trimmed = symbol.trim();
  return trimmed.length > SYMBOL_MAX ? `${trimmed.slice(0, SYMBOL_MAX - 1)}…` : trimmed;
}

function pickAj500<T extends { id: string }>(indexes: T[]): T | undefined {
  return indexes.find((index) => index.id === AJ500) ?? indexes[0];
}

function shape(count: number, indexes: IndexSummary[], ranked: Ranked[], limit: number): LandingFeed {
  return {
    aj500Count: count,
    indexes,
    ticker: ranked.slice(0, limit).map(({ symbol, price, change24h }) => ({ symbol, price, change24h })),
    top: ranked.slice(0, TOP).map(({ symbol, weight, price, change24h }) => ({ symbol, weight, price, change24h })),
    logos: ranked.slice(0, limit).map(({ symbol, icon }) => ({ symbol, icon })),
  };
}

export function snapshotFeed(snapshot: SnapshotLike, limit = 24): LandingFeed {
  const aj = pickAj500(snapshot.indexes);
  const holdings = aj?.holdings ?? [];
  const total = holdings.reduce((sum, h) => sum + h.units * h.referencePrice, 0);
  const ranked = holdings
    .map((h) => ({
      symbol: displaySymbol(h.symbol),
      weight: total > 0 ? (h.units * h.referencePrice) / total : 0,
      price: null,
      change24h: null,
      icon: null,
    }))
    .sort((a, b) => b.weight - a.weight);
  const indexes = snapshot.indexes.map((i) => ({ id: i.id, name: i.name, ticker: i.ticker, count: i.holdings.length }));
  return shape(holdings.length, indexes, ranked, limit);
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null;
const finite = (value: unknown): number | null => (typeof value === "number" && Number.isFinite(value) ? value : null);
const text = (value: unknown): string | null => (typeof value === "string" && value.trim() ? value : null);

function readHolding(raw: unknown): Ranked | null {
  if (!isRecord(raw)) return null;
  const token = isRecord(raw.token) ? raw.token : null;
  const symbol = text(token?.symbol) ?? text(raw.symbol);
  if (!symbol) return null;
  // valueIndex() sets `value` to null when the token is missing or its price is stale.
  const fresh = finite(raw.value) !== null && token !== null;
  const stats = token && isRecord(token.stats24h) ? token.stats24h : null;
  return {
    symbol: displaySymbol(symbol),
    weight: finite(raw.weight) ?? finite(raw.rebalanceWeight) ?? 0,
    price: fresh && token ? finite(token.usdPrice) : null,
    change24h: fresh ? finite(stats?.priceChange) : null,
    icon: text(token?.icon),
  };
}

export function liveFeed(overview: unknown, fallback: LandingFeed, limit = 24): LandingFeed {
  if (!isRecord(overview) || !Array.isArray(overview.indexes)) return fallback;
  const indexes = overview.indexes.filter(isRecord).flatMap((index) => {
    const id = text(index.id);
    const name = text(index.name);
    const ticker = text(index.ticker);
    if (!id || !name || !ticker || !Array.isArray(index.holdings)) return [];
    return [{ id, name, ticker, holdings: index.holdings as unknown[] }];
  });
  const aj = pickAj500(indexes);
  if (!aj) return fallback;
  const ranked = aj.holdings
    .map(readHolding)
    .filter((h): h is Ranked => h !== null)
    .sort((a, b) => b.weight - a.weight);
  if (ranked.length === 0) return fallback;
  const summaries = indexes.map(({ id, name, ticker, holdings }) => ({ id, name, ticker, count: holdings.length }));
  return shape(aj.holdings.length, summaries, ranked, limit);
}

/** What /api/landing sends: the shaped feed plus whether its prices are live. */
export type LandingPayload = LandingFeed & { live: boolean };

export function landingPayload(overview: unknown, fallback: LandingFeed): LandingPayload {
  const feed = liveFeed(overview, fallback);
  return { ...feed, live: feed !== fallback };
}

/** Reads /api/landing's JSON back into a feed. Anything malformed falls back to the published snapshot. */
export function readLandingPayload(raw: unknown, fallback: LandingFeed): { feed: LandingFeed; live: boolean } {
  if (!isRecord(raw) || !Array.isArray(raw.indexes) || !Array.isArray(raw.ticker) || !Array.isArray(raw.top) || !Array.isArray(raw.logos)) {
    return { feed: fallback, live: false };
  }
  const rows = (list: unknown[]) => list.filter((row): row is Record<string, unknown> => isRecord(row) && typeof row.symbol === "string");
  const feed: LandingFeed = {
    aj500Count: finite(raw.aj500Count) ?? fallback.aj500Count,
    indexes: raw.indexes
      .filter(isRecord)
      .flatMap((index) => {
        const id = text(index.id), name = text(index.name), ticker = text(index.ticker), count = finite(index.count);
        return id && name && ticker && count !== null ? [{ id, name, ticker, count }] : [];
      }),
    ticker: rows(raw.ticker).map((row) => ({ symbol: row.symbol as string, price: finite(row.price), change24h: finite(row.change24h) })),
    top: rows(raw.top).map((row) => ({ symbol: row.symbol as string, price: finite(row.price), change24h: finite(row.change24h), weight: finite(row.weight) ?? 0 })),
    logos: rows(raw.logos).map((row) => ({ symbol: row.symbol as string, icon: text(row.icon) })),
  };
  return { feed, live: raw.live === true };
}

export function formatPrice(price: number | null): string | null {
  if (price === null || !Number.isFinite(price) || price <= 0) return null;
  if (price >= 1000) return `$${Math.round(price).toLocaleString("en-US")}`;
  if (price >= 1) return `$${price.toFixed(2)}`;
  if (price >= 0.01) return `$${price.toFixed(4)}`;
  const decimals = Math.min(Math.ceil(-Math.log10(price)) + 2, 12);
  return `$${price.toFixed(decimals)}`;
}

export type ChangeDisplay = { text: string; direction: "up" | "down" | "flat" };

export function formatChange(change: number | null): ChangeDisplay | null {
  if (change === null || !Number.isFinite(change)) return null;
  const rounded = Math.round(change * 100) / 100;
  if (rounded === 0) return { text: "0.00%", direction: "flat" };
  return rounded > 0
    ? { text: `+${rounded.toFixed(2)}%`, direction: "up" }
    : { text: `−${Math.abs(rounded).toFixed(2)}%`, direction: "down" };
}
