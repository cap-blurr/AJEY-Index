import { test } from "node:test";
import assert from "node:assert/strict";
import { boardLine, quoteLine, stateLine } from "../lib/app/hosts.ts";

test("boardLine hands green boards to Django and red boards to Porky", () => {
  assert.equal(boardLine(4.2, false).who, "django");
  assert.equal(boardLine(25, false).who, "django");
  assert.equal(boardLine(-3, false).who, "porky");
  assert.equal(boardLine(-40, false).who, "porky");
});

test("boardLine has a bigger reaction for big moves", () => {
  assert.notEqual(boardLine(25, false).text, boardLine(2, false).text);
  assert.notEqual(boardLine(-25, false).text, boardLine(-2, false).text);
});

test("boardLine treats a flat board, a missing level and stale data as their own cases", () => {
  const flat = boardLine(0.2, false);
  const unknown = boardLine(null, false);
  const stale = boardLine(12, true);
  assert.equal(stale.who, "porky");
  assert.equal(unknown.who, "porky");
  assert.equal(new Set([flat.text, unknown.text, stale.text, boardLine(2, false).text]).size, 4);
});

test("quoteLine quotes the 24h move and keeps Porky on the cautious side", () => {
  assert.deepEqual(quoteLine(12.345), { who: "django", text: "Up 12.35% today. Fortune favours the furry." });
  assert.deepEqual(quoteLine(-8), { who: "porky", text: "Down 8.00% today. Read the route twice." });
  assert.equal(quoteLine(undefined).who, "porky");
  assert.equal(quoteLine(Number.NaN).who, "porky");
});

test("stateLine gives every empty, loading and error state a host", () => {
  for (const state of ["loading", "error", "empty", "wallet"] as const) {
    const line = stateLine(state);
    assert.ok(line.who === "django" || line.who === "porky", state);
    assert.ok(line.text.length > 0, state);
  }
  assert.equal(stateLine("error").who, "porky");
});
