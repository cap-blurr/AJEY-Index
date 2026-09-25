import { test } from "node:test";
import assert from "node:assert/strict";
import {
  initialLending,
  lendingAction,
  health,
  parseLending,
} from "../lib/lending-engine.ts";
test("receipt -> collateral -> borrow -> repay -> release conserves balances", () => {
  let s = lendingAction(initialLending, "collateral", 100, "a", 100);
  s = lendingAction(s, "borrow", 35, "a", 100);
  assert.equal(s.cash, 10035);
  assert.throws(() => lendingAction(s, "release", 1, "a", 100));
  s = lendingAction(s, "repay", 35, "a", 100);
  s = lendingAction(s, "release", 100, "a", 100);
  assert.equal(s.cash, 10000);
  assert.equal(s.debt.a, 0);
  assert.equal(s.collateral.a, 0);
});
test("supply and withdrawal conserve paper wallet", () => {
  let s = lendingAction(initialLending, "supply", 500, "a", 0);
  assert.equal(s.cash, 9500);
  assert.equal(s.supply, 500);
  s = lendingAction(s, "withdraw", 500, "a", 0);
  assert.equal(s.cash, 10000);
  assert.throws(() => lendingAction(s, "withdraw", 1, "a", 0));
});
test("isolated markets cannot borrow against other collateral", () => {
  const s = lendingAction(initialLending, "collateral", 100, "a", 100);
  assert.throws(() => lendingAction(s, "borrow", 1, "b", 100));
  assert.throws(() => lendingAction(s, "borrow", 35.01, "a", 100));
});
test("stress scenario exposes liquidation below threshold", () => {
  assert.equal(health(100, 35, 0.5), 25 / 35);
  assert.ok(health(100, 35, 1) > 1);
  assert.equal(health(0, 0), Infinity);
});
test("no negative, nonfinite, phantom collateral, or over-repayment", () => {
  for (const n of [-1, NaN, Infinity, 0, 0.001])
    assert.throws(() => lendingAction(initialLending, "borrow", n, "a", 0));
  assert.throws(() =>
    lendingAction(initialLending, "collateral", 101, "a", 100),
  );
  assert.throws(() => lendingAction(initialLending, "repay", 1, "a", 100));
  assert.deepEqual(
    parseLending({ cash: -1, supply: 0, collateral: {}, debt: {} }),
    initialLending,
  );
});
