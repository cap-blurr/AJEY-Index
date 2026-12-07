import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { PublicKey } from "@solana/web3.js";
import {
  BPS,
  K_ONE,
  SHARE_SCALE,
  V2_ACCOUNT_DISCRIMINATORS,
  V2_IX_DISCRIMINATORS,
  computeConstituentAmount,
  computeDailyDecay1e18,
  computeRequiredZapShares,
  decodeU128,
  encodeU128,
  pow1e18,
} from "../lib/solana/vault-v2.ts";

describe("ajey_vault_v2 TypeScript SDK & fixed-point invariants", () => {
  it("matches SHA-256 Anchor discriminators for every instruction and account", () => {
    for (const [name, expected] of Object.entries(V2_IX_DISCRIMINATORS)) {
      const actual = [
        ...createHash("sha256").update(`global:${name}`).digest().subarray(0, 8),
      ];
      assert.deepEqual(actual, expected, `Instruction discriminator mismatch: ${name}`);
    }
    for (const [name, expected] of Object.entries(V2_ACCOUNT_DISCRIMINATORS)) {
      const actual = [
        ...createHash("sha256").update(`account:${name}`).digest().subarray(0, 8),
      ];
      assert.deepEqual(actual, expected, `Account discriminator mismatch: ${name}`);
    }
  });

  it("computes daily decay factors within 2e-6 annual tolerance across creator fee rates", () => {
    for (const feeBps of [0, 25, 100, 200, 350, 500]) {
      const decay = computeDailyDecay1e18(feeBps);
      const annual = pow1e18(decay, 365n);
      const target = (K_ONE * (BPS - BigInt(feeBps))) / BPS;
      const diff = annual > target ? annual - target : target - annual;
      assert.ok(
        diff <= 2_000_000_000_000n,
        `Annual decay drift too high for ${feeBps} bps: ${diff}`,
      );
    }
  });

  it("round-trips u128 encoding and handles high-decimal meme constituent math without overflow", () => {
    const sample = 999_944_648_494_385_800n;
    assert.equal(decodeU128(encodeU128(sample), 0), sample);

    const shares = 50_000n * SHARE_SCALE;
    const bonkUnits = 500_000_000_000n; // 5M BONK * 10^5
    const reqIn = computeConstituentAmount(shares, bonkUnits, sample, true);
    const owedOut = computeConstituentAmount(shares, bonkUnits, sample, false);
    assert.ok(reqIn >= owedOut);
    assert.ok(reqIn - owedOut <= 1n);
  });

  it("decays zap share floor linearly from start quote to min slippage bound", () => {
    const start = 100n * SHARE_SCALE;
    const min = 98n * SHARE_SCALE;
    assert.equal(computeRequiredZapShares(start, min, 1000, 1200, 1000), start);
    assert.equal(computeRequiredZapShares(start, min, 1000, 1200, 1100), 99n * SHARE_SCALE);
    assert.equal(computeRequiredZapShares(start, min, 1000, 1200, 1200), min);

    const pk = PublicKey.unique();
    assert.equal(pk.toBuffer().length, 32);
  });
});
