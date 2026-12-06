import test from "node:test";
import assert from "node:assert/strict";
import {
  computeMetaHeatScore,
  extractDiscoveryTokensFromPoolPayload,
  simulateBasketBacktest,
} from "../lib/coingecko/discovery.ts";

test("computeMetaHeatScore ranks surging liquid narratives above thin noise", () => {
  const hotLiquid = computeMetaHeatScore({
    id: "ai-agents",
    name: "AI Agents",
    description: "Autonomous agents on Solana",
    h1VolChangePct: 42,
    h6VolChangePct: 180,
    h24VolChangePct: 95,
    reserveUsd: 8_500_000,
    fdvUsd: 120_000_000,
    h24VolumeUsd: 24_000_000,
    h24TxCount: 48_000,
  });

  const thinNoise = computeMetaHeatScore({
    id: "tiny-fad",
    name: "Tiny Fad",
    description: "Thin micro pools",
    h1VolChangePct: 5,
    h6VolChangePct: 800,
    h24VolChangePct: 10,
    reserveUsd: 12_000,
    fdvUsd: 30_000,
    h24VolumeUsd: 800,
    h24TxCount: 9,
  });

  assert.equal(hotLiquid.momentumLabel, "SURGING");
  assert.equal(hotLiquid.liquidityGrade, "DEEP");
  assert.equal(thinNoise.liquidityGrade, "THIN");
  assert.ok(hotLiquid.heatScore > thinNoise.heatScore);
});

test("extractDiscoveryTokensFromPoolPayload filters non-Solana and merges duplicate mints", () => {
  const payload = {
    data: [
      {
        id: "eth_0xabc",
        attributes: {
          address: "0xabc",
          base_token_price_usd: "1.2",
          reserve_in_usd: "900000",
          volume_usd: { h24: "500000" },
        },
        relationships: {
          network: { data: { id: "eth" } },
          base_token: { data: { id: "eth_0xdef" } },
        },
      },
      {
        id: "solana_Pool111111111111111111111111111111111111111",
        attributes: {
          address: "Pool111111111111111111111111111111111111111",
          name: "USDC / SOL",
          base_token_price_usd: "1.0",
          reserve_in_usd: "5000000",
          volume_usd: { h24: "9000000" },
        },
        relationships: {
          network: { data: { id: "solana" } },
          base_token: { data: { id: "solana_EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v" } },
        },
      },
      {
        id: "solana_Pool222222222222222222222222222222222222222",
        attributes: {
          address: "Pool222222222222222222222222222222222222222",
          name: "CATZ / SOL",
          base_token_price_usd: "0.05",
          reserve_in_usd: "120000",
          volume_usd: { h24: "300000" },
          transactions: { h1: { buys: 40, sells: 20, buyers: 30, sellers: 15 } },
        },
        relationships: {
          network: { data: { id: "solana" } },
          dex: { data: { id: "raydium" } },
          base_token: { data: { id: "solana_CatMint111111111111111111111111111111111111" } },
        },
      },
      {
        id: "solana_Pool333333333333333333333333333333333333333",
        attributes: {
          address: "Pool333333333333333333333333333333333333333",
          name: "CATZ / USDC",
          base_token_price_usd: "0.051",
          reserve_in_usd: "380000",
          volume_usd: { h24: "200000" },
          transactions: { h1: { buys: 10, sells: 5, buyers: 8, sellers: 4 } },
        },
        relationships: {
          network: { data: { id: "solana" } },
          dex: { data: { id: "meteora" } },
          base_token: { data: { id: "solana_CatMint111111111111111111111111111111111111" } },
        },
      },
    ],
    included: [
      {
        id: "solana_CatMint111111111111111111111111111111111111",
        type: "token",
        attributes: {
          address: "CatMint111111111111111111111111111111111111",
          name: "Cyber Cat",
          symbol: "CATZ",
          decimals: 6,
          image_url: "https://coin-images.coingecko.com/catz.png",
        },
      },
    ],
  };

  const tokens = extractDiscoveryTokensFromPoolPayload(payload);
  assert.equal(tokens.length, 1);
  assert.equal(tokens[0].symbol, "CATZ");
  assert.equal(tokens[0].liquidityUsd, 500_000);
  assert.equal(tokens[0].volume24hUsd, 500_000);
  assert.equal(tokens[0].primaryPoolAddress, "Pool333333333333333333333333333333333333333");
  assert.equal(tokens[0].buys1h, 50);
});

test("simulateBasketBacktest retains rugged coins without survivorship bias and applies k decay", () => {
  const day = 86_400;
  const t0 = 1_760_000_000;
  // Five volatile coins with out-of-phase swings; two rug (-95%) mid-window while one 3x's.
  const seriesByMint = {
    CoinA: Array.from({ length: 31 }, (_, d) => ({
      timestamp: t0 + d * day,
      close: (1 + (d / 30) * 2.0) * (1 + 0.12 * Math.sin(d * 1.1)),
    })),
    CoinB: Array.from({ length: 31 }, (_, d) => ({
      timestamp: t0 + d * day,
      close: d < 12 ? 1 + 0.15 * Math.cos(d * 1.3) : 0.05,
    })),
    CoinC: Array.from({ length: 31 }, (_, d) => ({
      timestamp: t0 + d * day,
      close: d < 18 ? 1 + 0.14 * Math.sin(d * 1.7 + 1) : 0.05,
    })),
    CoinD: Array.from({ length: 31 }, (_, d) => ({
      timestamp: t0 + d * day,
      close: Math.max(0.2, 1 + 0.18 * Math.cos(d * 0.9 + 2)),
    })),
    CoinE: Array.from({ length: 31 }, (_, d) => ({
      timestamp: t0 + d * day,
      close: Math.max(0.2, 1 + 0.16 * Math.sin(d * 1.5 + 3)),
    })),
  };

  const res = simulateBasketBacktest({
    seriesByMint,
    weightsByMint: { CoinA: 0.2, CoinB: 0.2, CoinC: 0.2, CoinD: 0.2, CoinE: 0.2 },
    annualStreamingFeeRate: 0.02,
    zapEachWayFeeRate: 0.006,
  });

  assert.ok(res !== null);
  assert.equal(res.constituentCount, 5);
  assert.equal(res.daysObserved, 30);
  const expectedK = Math.pow(0.98, 30 / 365);
  assert.ok(Math.abs(res.kEnd - expectedK) < 1e-5);
  // Survivorship check: if CoinB & CoinC had been dropped on rug, gross end NAV would exceed 140; keeping them caps it around ~100-115.
  const endPt = res.points[res.points.length - 1];
  assert.ok(endPt.basketGrossNav < 135, `Expected rugged coins kept in NAV, got ${endPt.basketGrossNav}`);
  assert.ok(res.volReductionPct > 0, `Expected positive vol reduction, got ${res.volReductionPct}`);
});
