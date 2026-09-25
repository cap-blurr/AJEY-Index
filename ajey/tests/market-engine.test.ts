import { test } from "node:test";
import assert from "node:assert/strict";
import {
  normalizeTokens,
  eligibleMemes,
  createSnapshot,
  valueIndex,
  snapshotSchema,
  type MarketToken,
  PRICE_MAX_AGE,
} from "../lib/markets/engine.ts";
const now = Date.parse("2026-09-26T01:00:00Z");
const alphabet = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
function id(n: number) {
  let s = "";
  do {
    s = alphabet[n % 58] + s;
    n = Math.floor(n / 58);
  } while (n);
  return s.padStart(44, "1");
}
function universe(): MarketToken[] {
  return Array.from({ length: 1100 }, (_, n) => ({
    id: id(n + 1),
    symbol: `T${n}`,
    name: `Test ${n}`,
    decimals: 6,
    usdPrice: n + 1,
    mcap: 200_000 + n * 1000,
    liquidity: 50_000,
    isVerified: true,
    tags: ["meme"],
    updatedAt: new Date(now).toISOString(),
    stats24h: {},
    audit: { freezeAuthorityDisabled: true, mintAuthorityDisabled: true },
  }));
}
test("normalization rejects malformed prices and keeps only newest duplicate", () => {
  const [a] = universe();
  const rows = normalizeTokens([
    a,
    { ...a, usdPrice: 5, updatedAt: new Date(now + 1).toISOString() },
    { ...a, id: id(9000), usdPrice: Infinity },
  ]);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].usdPrice, 5);
  assert.throws(() => normalizeTokens({ status: 400 }));
});
test("eligibility rejects stale, unknown authority, low liquidity, non-memes and future observations", () => {
  const [a] = universe();
  const bad = [
    { ...a, updatedAt: new Date(now - PRICE_MAX_AGE - 1).toISOString() },
    { ...a, audit: {} },
    { ...a, liquidity: 24999 },
    { ...a, tags: [] },
    { ...a, updatedAt: new Date(now + 120000).toISOString() },
  ];
  assert.equal(eligibleMemes(bad, now).length, 0);
  assert.equal(eligibleMemes([a], now).length, 1);
});
test("AJ500 holds 500 unique equal-weight constituents and base value is conserved", () => {
  const tokens = universe(),
    s = createSnapshot(tokens, undefined, now),
    v = valueIndex(s.indexes[0], tokens, now);
  assert.equal(v.holdings.length, 500);
  assert.ok(Math.abs(v.level! - 1000) < 1e-8);
  assert.ok(v.holdings.every((h) => Math.abs(h.weight! - 0.002) < 1e-12));
  assert.equal(new Set(v.holdings.map((h) => h.mint)).size, 500);
});
test("membership and quantities do not reset within the month as prices change", () => {
  const tokens = universe(),
    s = createSnapshot(tokens, undefined, now);
  const changed = tokens.map((t) => ({
    ...t,
    usdPrice: t.usdPrice * 2,
    mcap: t.mcap * 3,
  }));
  const next = createSnapshot(changed, s, now + 1000);
  assert.deepEqual(next.indexes, s.indexes);
  assert.ok(Math.abs(next.history.at(-1)!.levels.aj500! - 2000) < 1e-8);
});
test("monthly reconstitution preserves index level instead of resetting returns", () => {
  const tokens = universe(),
    s = createSnapshot(tokens, undefined, now),
    oct = Date.parse("2026-10-01T00:01:00Z");
  const nextTokens = tokens.map((t) => ({
    ...t,
    usdPrice: t.usdPrice * 1.5,
    updatedAt: new Date(oct).toISOString(),
  }));
  const next = createSnapshot(nextTokens, s, oct);
  assert.equal(next.indexes[0].inceptionAt, s.indexes[0].inceptionAt);
  assert.notEqual(next.indexes[0].rebalanceAt, s.indexes[0].rebalanceAt);
  assert.ok(
    Math.abs(valueIndex(next.indexes[0], nextTokens, oct).level! - 1500) < 1e-8,
  );
});
test("a missing constituent blocks valuation and monthly rebalance, without reweighting survivors", () => {
  const tokens = universe(),
    s = createSnapshot(tokens, undefined, now);
  const missing = tokens.filter((t) => t.id !== s.indexes[0].holdings[0].mint);
  const v = valueIndex(s.indexes[0], missing, now);
  assert.equal(v.level, null);
  assert.equal(v.missing, 1);
  assert.ok(v.holdings.every((h) => h.weight === null));
  const oct = Date.parse("2026-10-01T00:01:00Z");
  assert.throws(
    () =>
      createSnapshot(
        missing.map((t) => ({ ...t, updatedAt: new Date(oct).toISOString() })),
        s,
        oct,
      ),
    /Cannot rebalance/,
  );
});
test("underfilled index reports real size; coverage failures halt publication", () => {
  const tokens = universe().map((t, n) => ({
    ...t,
    tags: n < 75 ? ["meme"] : [],
  }));
  assert.equal(
    createSnapshot(tokens, undefined, now).indexes[0].holdings.length,
    75,
  );
  assert.throws(
    () => createSnapshot(tokens.slice(0, 999), undefined, now),
    /coverage/,
  );
  assert.throws(
    () =>
      createSnapshot(
        tokens.map((t) => ({ ...t, tags: [] })),
        undefined,
        now,
      ),
    /50 eligible/,
  );
});
test("manifest validation rejects duplicated holdings", () => {
  const s = createSnapshot(universe(), undefined, now);
  s.indexes[0].holdings[1] = s.indexes[0].holdings[0];
  assert.equal(snapshotSchema.safeParse(s).success, false);
});
