import test from "node:test";
import assert from "node:assert/strict";
import {
  parseUnits,
  formatUnits,
  ceilDiv,
  debtAmount,
  healthFactor,
  U64_MAX,
} from "../lib/solana/amounts.ts";
test("decimal input never passes through floating point", () => {
  assert.equal(parseUnits("123456789.123456"), 123456789123456n);
  assert.equal(parseUnits("0.000001"), 1n);
  assert.equal(formatUnits(U64_MAX), "18446744073709.551615");
  assert.equal(parseUnits(formatUnits(U64_MAX)), U64_MAX);
});
test("reject invalid, negative, zero, overprecision and overflowing amounts", () => {
  for (const s of [
    "-1",
    "0",
    "NaN",
    "Infinity",
    "1e4",
    "0.0000001",
    "18446744073709.551616",
    "1.2.3",
    "",
  ])
    assert.throws(() => parseUnits(s));
});
test("debt rounds up and health uses conservative collateral value", () => {
  assert.equal(ceilDiv(10n, 3n), 4n);
  assert.equal(debtAmount(1n, 10n, 3n), 4n);
  assert.equal(healthFactor(100_000_000n, 1_000_000n, 25_000_000n), 2);
  assert.equal(healthFactor(0n, 1_000_000n, 0n), null);
});
