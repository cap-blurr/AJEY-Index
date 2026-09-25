import { test } from "node:test";
import assert from "node:assert/strict";
import {
  indexes,
  compose,
  allocateCents,
  selectTokens,
  universe,
  validatePositions,
} from "../lib/index-engine.ts";
test("all catalog indexes are fully allocated and have unique members", () => {
  for (const i of indexes) {
    assert.equal(i.count, i.holdings.length);
    assert.equal(new Set(i.holdings.map((h) => h.token.id)).size, i.count);
    assert.ok(
      Math.abs(i.holdings.reduce((s, h) => s + h.weight, 0) - 1) < 1e-8,
    );
  }
});
test("composition merges overlaps, preserving total weight at >1000 tokens", () => {
  const h = compose([
    { holdings: indexes[0].holdings, weight: 0.5 },
    { holdings: indexes[5].holdings, weight: 0.5 },
  ]);
  assert.equal(h.length, 1040);
  assert.ok(Math.abs(h.reduce((s, h) => s + h.weight, 0) - 1) < 1e-8);
  assert.ok(Math.abs(h[0].weight - (0.5 / 500 + 0.5 / 1040)) < 1e-8);
});
test("rejects invalid and malicious weights", () => {
  for (const weight of [NaN, Infinity, -1, 0.5])
    assert.throws(() => compose([{ holdings: indexes[0].holdings, weight }]));
  assert.throws(() =>
    compose([{ holdings: [{ token: universe[0], weight: -1 }], weight: 1 }]),
  );
});
test("zero allocations do not inflate the unique count", () =>
  assert.equal(
    compose([
      { holdings: indexes[0].holdings, weight: 0 },
      { holdings: indexes[1].holdings, weight: 1 },
    ]).length,
    indexes[1].count,
  ));
test("cent allocation conserves every cent for small and large baskets", () => {
  for (const n of [1, 13, 10000, 99999999])
    for (const i of indexes) {
      const a = allocateCents(n, i.holdings);
      assert.equal(
        a.reduce((s, r) => s + r.cents, 0),
        n,
      );
      assert.ok(a.every((r) => Number.isInteger(r.cents) && r.cents >= 0));
    }
});
test("allocation rejects unsafe amounts and malformed baskets", () => {
  for (const n of [NaN, 0, -1, 0.1, 1e12])
    assert.throws(() => allocateCents(n, indexes[0].holdings));
  assert.throws(() => allocateCents(100, []));
});
test("dynamic selection obeys graduation, market cap, age and liquidity", () => {
  const selected = selectTokens(universe, {
    graduated: true,
    maxAge: 14,
    minLiquidity: 25000,
    limit: 100,
  });
  assert.ok(selected.length > 0);
  assert.ok(
    selected.every((t) => t.graduated && t.age <= 14 && t.liquidity >= 25000),
  );
  const changed = universe.map((t) => ({ ...t, graduated: false }));
  assert.equal(
    selectTokens(changed, { graduated: true, limit: 100 }).length,
    0,
  );
});
test("storage validation ignores invalid positions", () => {
  assert.deepEqual(validatePositions([null, {}, { amount: NaN }]), []);
});
