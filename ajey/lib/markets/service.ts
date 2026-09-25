import baseline from "../../data/market-snapshot.json";
import {
  snapshotSchema,
  valueIndex,
  eligibleMemes,
  etfMints,
  fresh,
  type MarketToken,
  type Snapshot,
} from "./engine.ts";
import { fetchUniverse } from "./provider.ts";
let cache: { at: number; tokens: MarketToken[] } | undefined;
let inflight: Promise<MarketToken[]> | undefined;
export async function liveTokens() {
  if (cache && Date.now() - cache.at < 60_000) return cache.tokens;
  if (!inflight)
    inflight = fetchUniverse()
      .then((tokens) => {
        cache = { at: Date.now(), tokens };
        return tokens;
      })
      .finally(() => {
        inflight = undefined;
      });
  return inflight;
}
async function composition(): Promise<{
  snapshot: Snapshot;
  publication: string;
}> {
  return {
    snapshot: snapshotSchema.parse(baseline),
    publication: "Station generated composition · release publication",
  };
}
export async function marketOverview() {
  const [tokens, { snapshot, publication }] = await Promise.all([
    liveTokens(),
    composition(),
  ]);
  const now = Date.now();
  const indexes = snapshot.indexes.map((d) => valueIndex(d, tokens, now));
  const selected = new Set(
    indexes.flatMap((i) => i.holdings.map((h) => h.mint)),
  );
  // Send only the public universe relevant to the product, not the 5MB provider payload.
  const memes = tokens
    .filter((t) => t.tags.includes("meme") || selected.has(t.id))
    .sort((a, b) => b.mcap - a.mcap);
  return {
    fetchedAt: new Date(now).toISOString(),
    source: "Jupiter Tokens V2",
    publication,
    processedAt: snapshot.observedAt,
    processorDelayed: now - Date.parse(snapshot.observedAt) > 3 * 60 * 60_000,
    universeCount: tokens.length,
    eligibleCount: eligibleMemes(tokens, now).length,
    indexes,
    tokens: memes,
    etfs: tokens
      .filter((t) => etfMints.has(t.id))
      .map((t) => ({ ...t, stale: !fresh(t, now) })),
    history: snapshot.history,
    methodology: "ajey-meme-v1",
    settlement: "reference-index",
    priceMaxAgeSeconds: 900,
  };
}
export type MarketOverview = Awaited<ReturnType<typeof marketOverview>>;
