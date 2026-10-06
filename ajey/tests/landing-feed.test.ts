import { test } from "node:test";
import assert from "node:assert/strict";
import {
  displaySymbol,
  formatChange,
  formatPrice,
  landingPayload,
  liveFeed,
  readLandingPayload,
  snapshotFeed,
  type SnapshotLike,
} from "../lib/landing/market-feed.ts";

const snapshot: SnapshotLike = {
  indexes: [
    {
      id: "aj500",
      name: "AJ 500",
      ticker: "AJ500",
      holdings: [
        { symbol: "SMALL", units: 1, referencePrice: 1 },
        { symbol: "BIG", units: 3, referencePrice: 1 },
        { symbol: "MID", units: 2, referencePrice: 1 },
      ],
    },
    { id: "meme20", name: "The Culture 20", ticker: "CULT20", holdings: [{ symbol: "BIG", units: 1, referencePrice: 1 }] },
  ],
};
const fallback = snapshotFeed(snapshot);

function holding(symbol: string, weight: number | null, rebalanceWeight: number, token: Record<string, unknown> | null, value: number | null) {
  return { mint: `mint-${symbol}`, symbol, weight, rebalanceWeight, value, token };
}

test("snapshotFeed ranks AJ 500 holdings by weight and carries no prices", () => {
  assert.equal(fallback.aj500Count, 3);
  assert.deepEqual(fallback.ticker.map((r) => r.symbol), ["BIG", "MID", "SMALL"]);
  assert.ok(fallback.ticker.every((r) => r.price === null && r.change24h === null));
  assert.deepEqual(fallback.indexes.map((i) => [i.ticker, i.count]), [["AJ500", 3], ["CULT20", 1]]);
  assert.equal(fallback.top[0].symbol, "BIG");
  assert.equal(fallback.top[0].weight, 0.5);
  assert.ok(fallback.logos.every((l) => l.icon === null));
});

test("snapshotFeed respects the row limit", () => {
  assert.equal(snapshotFeed(snapshot, 2).ticker.length, 2);
  assert.equal(snapshotFeed(snapshot, 2).top.length, 3);
});

test("liveFeed uses live prices, 24h change and icons, finding the AJ 500 even when it is not first", () => {
  const overview = {
    indexes: [
      { id: "meme20", name: "The Culture 20", ticker: "CULT20", holdings: [holding("A", 1, 1, { symbol: "A", usdPrice: 1 }, 1)] },
      {
        id: "aj500",
        name: "AJ 500",
        ticker: "AJ500",
        holdings: [
          holding("PENGU", 0.3, 0.25, { symbol: "PENGU", usdPrice: 0.00964305, icon: "https://img.example/pengu.png", stats24h: { priceChange: 4.6 } }, 3),
          holding("TRUMP", 0.5, 0.25, { symbol: "TRUMP", usdPrice: 2.05473, stats24h: { priceChange: -1.71 } }, 5),
          holding("BONK", 0.2, 0.5, { symbol: "Bonk", usdPrice: 0.0000039, stats24h: {} }, 2),
        ],
      },
    ],
  };
  const feed = liveFeed(overview, fallback);
  assert.notEqual(feed, fallback);
  assert.equal(feed.aj500Count, 3);
  assert.deepEqual(feed.ticker.map((r) => r.symbol), ["TRUMP", "PENGU", "Bonk"]);
  assert.deepEqual(feed.ticker[0], { symbol: "TRUMP", price: 2.05473, change24h: -1.71 });
  assert.equal(feed.ticker[2].change24h, null);
  assert.deepEqual(feed.logos[1], { symbol: "PENGU", icon: "https://img.example/pengu.png" });
  assert.equal(feed.logos[0].icon, null);
  assert.deepEqual(feed.top[0], { symbol: "TRUMP", weight: 0.5, price: 2.05473, change24h: -1.71 });
  assert.deepEqual(feed.indexes.map((i) => i.ticker), ["CULT20", "AJ500"]);
});

test("liveFeed falls back to rebalance weights and hides prices for missing or stale tokens", () => {
  const overview = {
    indexes: [
      {
        id: "aj500",
        name: "AJ 500",
        ticker: "AJ500",
        holdings: [
          holding("GONE", null, 0.4, null, null),
          holding("STALE", null, 0.1, { symbol: "STALE", usdPrice: 3, stats24h: { priceChange: 9 } }, null),
          holding("OK", null, 0.5, { symbol: "OK", usdPrice: 1.5, stats24h: { priceChange: 0.004 } }, 1.5),
        ],
      },
    ],
  };
  const feed = liveFeed(overview, fallback);
  assert.deepEqual(feed.ticker.map((r) => r.symbol), ["OK", "GONE", "STALE"]);
  assert.deepEqual(feed.ticker[1], { symbol: "GONE", price: null, change24h: null });
  assert.deepEqual(feed.ticker[2], { symbol: "STALE", price: null, change24h: null });
  assert.equal(feed.top[0].weight, 0.5);
});

test("liveFeed returns the fallback object for unusable responses", () => {
  const unusable: unknown[] = [
    null,
    "nope",
    {},
    { error: "Market data unavailable" },
    { indexes: "nope" },
    { indexes: [] },
    { indexes: [{ id: "aj500", name: "AJ 500", ticker: "AJ500", holdings: [] }] },
    { indexes: [{ id: "aj500", name: "AJ 500", ticker: "AJ500", holdings: [{ weight: 1 }] }] },
  ];
  for (const input of unusable) assert.equal(liveFeed(input, fallback), fallback, JSON.stringify(input));
});

test("landingPayload round-trips through JSON and says whether prices are live", () => {
  const overview = {
    indexes: [
      {
        id: "aj500",
        name: "AJ 500",
        ticker: "AJ500",
        holdings: [
          holding("PENGU", 0.3, 0.25, { symbol: "PENGU", usdPrice: 0.00964305, icon: "https://img.example/pengu.png", stats24h: { priceChange: 4.6 } }, 3),
          holding("TRUMP", 0.7, 0.75, { symbol: "TRUMP", usdPrice: 2.05473, stats24h: { priceChange: -1.71 } }, 5),
        ],
      },
    ],
  };
  const payload = landingPayload(overview, fallback);
  assert.equal(payload.live, true);
  const { feed, live } = readLandingPayload(JSON.parse(JSON.stringify(payload)), fallback);
  assert.equal(live, true);
  assert.deepEqual(feed, liveFeed(overview, fallback));

  const stale = landingPayload({ error: "down" }, fallback);
  assert.equal(stale.live, false);
  assert.deepEqual(readLandingPayload(JSON.parse(JSON.stringify(stale)), fallback), { feed: fallback, live: false });
});

test("readLandingPayload falls back on malformed JSON", () => {
  for (const input of [null, "nope", {}, { ticker: [] }, { indexes: [], ticker: "x", top: [], logos: [] }]) {
    assert.deepEqual(readLandingPayload(input, fallback), { feed: fallback, live: false }, JSON.stringify(input));
  }
  const { feed } = readLandingPayload({ live: true, aj500Count: "x", indexes: [{ id: "a" }], ticker: [{ symbol: "OK", price: "1" }, { nope: 1 }], top: [], logos: [{ symbol: "OK", icon: 5 }] }, fallback);
  assert.equal(feed.aj500Count, fallback.aj500Count);
  assert.deepEqual(feed.indexes, []);
  assert.deepEqual(feed.ticker, [{ symbol: "OK", price: null, change24h: null }]);
  assert.deepEqual(feed.logos, [{ symbol: "OK", icon: null }]);
});

test("formatPrice picks sensible precision", () => {
  assert.equal(formatPrice(null), null);
  assert.equal(formatPrice(0), null);
  assert.equal(formatPrice(Number.NaN), null);
  assert.equal(formatPrice(1234.5), "$1,235");
  assert.equal(formatPrice(82.6748), "$82.67");
  assert.equal(formatPrice(0.241319), "$0.2413");
  assert.equal(formatPrice(0.00964305), "$0.00964");
  assert.equal(formatPrice(0.00000394003), "$0.00000394");
});

test("formatChange signs, rounds and classifies", () => {
  assert.equal(formatChange(null), null);
  assert.equal(formatChange(Number.POSITIVE_INFINITY), null);
  assert.deepEqual(formatChange(4.6), { text: "+4.60%", direction: "up" });
  assert.deepEqual(formatChange(-1.714), { text: "−1.71%", direction: "down" });
  assert.deepEqual(formatChange(0.004), { text: "0.00%", direction: "flat" });
  assert.deepEqual(formatChange(-0.004), { text: "0.00%", direction: "flat" });
});

test("displaySymbol trims and truncates long symbols", () => {
  assert.equal(displaySymbol("  WIF "), "WIF");
  assert.equal(displaySymbol("jelly-my-jelly"), "jelly-my-je…");
  assert.equal(displaySymbol("TWELVECHARSX"), "TWELVECHARSX");
});
