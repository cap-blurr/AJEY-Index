import { test } from "node:test";
import assert from "node:assert/strict";
import { TAPE_SECONDS, tapeTime } from "../lib/landing/tape.ts";

test("tapeTime maps scroll progress onto a 7:42 tape", () => {
  assert.equal(TAPE_SECONDS, 462);
  assert.equal(tapeTime(0), "00:00:00");
  assert.equal(tapeTime(0.5), "00:03:51");
  assert.equal(tapeTime(1), "00:07:42");
});

test("tapeTime clamps out-of-range and invalid progress", () => {
  assert.equal(tapeTime(-1), "00:00:00");
  assert.equal(tapeTime(2), "00:07:42");
  assert.equal(tapeTime(Number.NaN), "00:00:00");
  assert.equal(tapeTime(1, 3725), "01:02:05");
});
