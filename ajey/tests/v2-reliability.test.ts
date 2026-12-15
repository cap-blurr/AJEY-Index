import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Keypair, PublicKey, SystemProgram, Transaction } from "@solana/web3.js";
import * as txExec from "../lib/solana/tx-executor.ts";
import {
  buildWalletScopedStorageKey,
  computeSafeSupplyCapWholeShares,
  confirmSignatureHttp,
  getMultipleAccountsInfoChunked,
  withSigningTimeout,
} from "../lib/solana/tx-executor.ts";
import { formatSolanaTxError } from "../lib/solana/wallet-connector.ts";
import * as walletConn from "../lib/solana/wallet-connector.ts";
import * as starterLib from "../lib/starter-indexes.ts";
import * as basketState from "../components/lab/basket-state.ts";
import { DEFAULT_BASKET_DRAFT } from "../components/lab/basket-state.ts";

describe("v2 Solana HTTP confirmation, RPC chunking & wallet isolation", () => {
  it("confirmSignatureHttp resolves immediately via HTTP getSignatureStatuses without WebSocket subscribe", async () => {
    let statusCalls = 0;
    let wsConfirmCalled = false;
    const fakeConn = {
      async confirmTransaction() {
        wsConfirmCalled = true;
        throw new Error("WebSocket confirmTransaction must never be called");
      },
      async getSignatureStatuses(sigs: string[]) {
        statusCalls++;
        assert.deepEqual(sigs, ["5iX6testSig"]);
        if (statusCalls === 1) {
          return { value: [{ confirmationStatus: "processed", err: null }] };
        }
        return { value: [{ confirmationStatus: "confirmed", err: null }] };
      },
      async getBlockHeight() {
        return 100;
      },
    };

    const res = await confirmSignatureHttp(fakeConn, "5iX6testSig", 500, {
      pollIntervalMs: 5,
      maxPolls: 5,
    });
    assert.equal(res, "confirmed");
    assert.equal(wsConfirmCalled, false);
    assert.equal(statusCalls, 2);
  });

  it("confirmSignatureHttp throws on-chain program error immediately", async () => {
    const fakeConn = {
      async getSignatureStatuses() {
        return { value: [{ confirmationStatus: "confirmed", err: { InstructionError: [0, { Custom: 6000 }] } }] };
      },
      async getBlockHeight() {
        return 100;
      },
    };

    await assert.rejects(
      () => confirmSignatureHttp(fakeConn, "errSig", 500, { pollIntervalMs: 5, maxPolls: 3 }),
      /Transaction failed on-chain/i,
    );
  });

  it("confirmSignatureHttp checks status once more before declaring block height expired", async () => {
    let blockCalls = 0;
    let statusCalls = 0;
    const fakeConn = {
      async getSignatureStatuses() {
        statusCalls++;
        // Call 1 (i=0): null; Call 2 (i=1): null -> triggers getBlockHeight()=600 > 500 -> Call 3 (final recheck): confirmed
        if (statusCalls >= 3) {
          return { value: [{ confirmationStatus: "confirmed", err: null }] };
        }
        return { value: [null] };
      },
      async getBlockHeight() {
        blockCalls++;
        return 600; // > lastValidBlockHeight 500
      },
    };

    const res = await confirmSignatureHttp(fakeConn, "edgeSig", 500, {
      pollIntervalMs: 5,
      maxPolls: 3,
    });
    assert.equal(res, "confirmed");
    assert.equal(blockCalls, 1);
    assert.equal(statusCalls, 3);
  });

  it("withSigningTimeout rejects cleanly if a wallet extension hangs without responding", async () => {
    const never = new Promise<string>(() => {});
    await assert.rejects(
      () => withSigningTimeout(never, 25),
      /wallet approval timed out/i,
    );
  });

  it("getMultipleAccountsInfoChunked splits >100 pubkeys into batches of at most 100", async () => {
    const batchSizes: number[] = [];
    const fakeConn = {
      async getMultipleAccountsInfo(keys: PublicKey[]) {
        batchSizes.push(keys.length);
        return keys.map((k) => ({ owner: k, data: Buffer.alloc(8) }));
      },
    };
    const pubkeys = Array.from({ length: 235 }, () => PublicKey.unique());
    const result = await getMultipleAccountsInfoChunked(fakeConn, pubkeys, 100);
    assert.equal(result.length, 235);
    assert.deepEqual(batchSizes, [100, 100, 35]);
  });

  it("buildWalletScopedStorageKey strictly isolates storage per wallet address and guest", () => {
    const guestKey = buildWalletScopedStorageKey("ajey-draft", "");
    const testerKey = buildWalletScopedStorageKey(
      "ajey-draft",
      "7AfyMgbj7VjQdt9TkKQdb5GsN3gkAgkFW1ActfcBnnw8",
    );
    const adminKey = buildWalletScopedStorageKey(
      "ajey-draft",
      "4MsFftUp62dNXAbFTpip1prCWJFaJcQ9i7CqaFoaVp4s",
    );
    assert.notEqual(guestKey, testerKey);
    assert.notEqual(testerKey, adminKey);
    assert.ok(testerKey.includes("7AfyMgbj"));
  });

  it("computeSafeSupplyCapWholeShares never caps below mintedSupply + pendingFeeShares", () => {
    const cap = computeSafeSupplyCapWholeShares({
      mintedSupplyRaw: 40_000n * 1_000_000n,
      pendingFeeSharesRaw: 1_500n * 1_000_000n,
      impliedDepthCapUsd: 12_000,
      navPerShareUsd: 1.0,
    });
    assert.ok(cap >= 41_500, `Expected cap >= 41500, got ${cap}`);
  });

  it("forbids WebSocket connection.confirmTransaction in browser client components", () => {
    const clientFiles = [
      "components/lab/compose-studio.tsx",
      "components/lab/vault-desk.tsx",
      "components/lab/security-admin.tsx",
    ];
    for (const file of clientFiles) {
      const src = readFileSync(file, "utf8");
      assert.equal(
        /\.(confirmTransaction)\s*\(/.test(src),
        false,
        `${file} must use confirmSignatureHttp instead of WebSocket connection.confirmTransaction()`,
      );
    }
  });

  it("ensures VaultDesk and SecurityAdmin JSX contain no raw markdown backticks or unimported Buffer calls", () => {
    const secSrc = readFileSync("components/lab/security-admin.tsx", "utf8");
    assert.equal(
      /\bBuffer\./.test(secSrc),
      false,
      "security-admin.tsx must not rely on global unimported Buffer",
    );

    for (const file of [
      "components/lab/compose-studio.tsx",
      "components/lab/discover-metas.tsx",
      "components/lab/vault-desk.tsx",
      "components/lab/security-admin.tsx",
      "components/lab/leaderboards.tsx",
    ]) {
      const lines = readFileSync(file, "utf8").split("\n");
      for (let i = 0; i < lines.length; i++) {
        const line = lines[i];
        if (
          /`[a-zA-Z0-9_.*[\]"', ]+`/.test(line) &&
          !/^\s*(const|let|return|throw|onNotify|setError|setBusy|setDeploy|recordSig|href=|className=|aria-|title=|console|label:|onStatus:)/.test(
            line,
          ) &&
          !/\$\{/.test(line)
        ) {
          assert.fail(`Raw markdown backtick rendered in JSX at ${file}:${i + 1}: ${line.trim()}`);
        }
      }
    }
  });

  it("formatSolanaTxError maps exact ajey_vault_v2 Anchor hex and decimal Custom error codes", () => {
    // MintPaused = 6019 = 0x1783
    assert.match(
      formatSolanaTxError(new Error("Simulation failed: custom program error: 0x1783")),
      /paused/i,
    );
    assert.match(
      formatSolanaTxError(
        new Error('Transaction failed on-chain: {"InstructionError":[0,{"Custom":6019}]}'),
      ),
      /paused/i,
    );
    // SupplyCapExpired = 6021 = 0x1785
    assert.match(
      formatSolanaTxError(new Error("custom program error: 0x1785")),
      /depth cap|heartbeat|Refresh/i,
    );
    // SupplyCapExceeded = 6022 = 0x1786
    assert.match(
      formatSolanaTxError(new Error("custom program error: 0x1786")),
      /2% pool-depth safety cap/i,
    );
    // BelowMinimumShares = 6023 = 0x1787
    assert.match(
      formatSolanaTxError(new Error("custom program error: 0x1787")),
      /1\.0|whole share/i,
    );

    // Parse protocol/programs/ajey_vault_v2/src/lib.rs VaultError enum directly so codes never drift
    const rustSrc = readFileSync("protocol/programs/ajey_vault_v2/src/lib.rs", "utf8");
    const enumBody = rustSrc.split("pub enum VaultError {")[1]?.split("}")[0] ?? "";
    const variants = [...enumBody.matchAll(/^\s*([A-Z][A-Za-z0-9_]*)\s*,/gm)].map((m) => m[1]);
    assert.equal(variants.indexOf("MintPaused"), 19);
    assert.equal(variants.indexOf("RoleSeparationViolation"), 45);
    assert.equal(variants.indexOf("NoPendingAdminTransfer"), 46);
    assert.equal(variants.indexOf("MathOverflow"), 47);

    // RoleSeparationViolation = 6045 = 0x179d
    assert.match(
      formatSolanaTxError(new Error('{"InstructionError":[0,{"Custom":6045}]}')),
      /distinct|role/i,
    );
    assert.match(
      formatSolanaTxError(new Error("custom program error: 0x179d")),
      /distinct|role/i,
    );
    // NoPendingAdminTransfer = 6046 = 0x179e
    assert.match(
      formatSolanaTxError(new Error('{"InstructionError":[0,{"Custom":6046}]}')),
      /pending 2-step admin transfer/i,
    );
    // MathOverflow = 6047 = 0x179f must NOT be misreported as RoleSeparationViolation
    assert.doesNotMatch(
      formatSolanaTxError(new Error('{"InstructionError":[0,{"Custom":6047}]}')),
      /5 protocol role keys/i,
    );
    // 0x1789 is InvalidArgumentLength (6025), NOT MintPaused!
    assert.doesNotMatch(
      formatSolanaTxError(new Error("custom program error: 0x1789")),
      /paused by the Emergency Guardian/i,
    );
  });

  it("packInstructionGroups keeps dependent [CreateATA, MintTo] pairs together across parallel batches", () => {
    const fn = (txExec as Record<string, unknown>).packInstructionGroups as
      | (<T>(groups: T[][], maxPerBatch?: number) => T[][])
      | undefined;
    assert.equal(typeof fn, "function", "packInstructionGroups must be exported");

    // 1 standalone ix followed by five 2-ix [CreateATA, MintTo] pairs with maxPerBatch = 10:
    // Batch 0 must hold 1 + 2*4 = 9 items (NOT 10, which would split pair #5!) and Batch 1 holds pair #5 (2 items).
    const groups = [
      ["initShareAta"],
      ["createAta1", "mintTo1"],
      ["createAta2", "mintTo2"],
      ["createAta3", "mintTo3"],
      ["createAta4", "mintTo4"],
      ["createAta5", "mintTo5"],
    ];
    const batches = fn!(groups, 10);
    assert.equal(batches.length, 2);
    assert.equal(batches[0].length, 9);
    assert.deepEqual(batches[1], ["createAta5", "mintTo5"]);
  });

  it("findBasketByFocusQuery prioritizes exact id or address match over symbol when custom vaults reuse a starter ticker", () => {
    const fn = (basketState as Record<string, unknown>).findBasketByFocusQuery as
      | (<T extends { id: string; address: string; symbol: string }>(
          baskets: T[],
          query: string,
        ) => T | undefined)
      | undefined;
    assert.equal(typeof fn, "function", "findBasketByFocusQuery must be exported");

    const customHigherVol = {
      id: "9CustomPda1111111111111111111111111111111111",
      address: "9CustomPda1111111111111111111111111111111111",
      symbol: "CATCBL",
    };
    const officialStarter = {
      id: "catcbl",
      address: "8HgGcxe9nYpAahr81pLXEc6bQibBZExaiUbYejqsitqb",
      symbol: "CATCBL",
    };

    // Even when customHigherVol appears FIRST in sorted baskets, /app/vaults/catcbl MUST select officialStarter!
    assert.equal(
      fn!([customHigherVol, officialStarter], "catcbl")?.address,
      officialStarter.address,
    );
    // And deep-linking to the custom vault's PDA selects customHigherVol
    assert.equal(
      fn!([customHigherVol, officialStarter], customHigherVol.address)?.address,
      customHigherVol.address,
    );
  });

  it("sendAndConfirmServerTxHttp signs, broadcasts via HTTP, and confirms without WebSocket subscribe", async () => {
    const fn = (txExec as Record<string, unknown>).sendAndConfirmServerTxHttp as
      | ((
          conn: unknown,
          tx: Transaction,
          signers: Keypair[],
          opts?: { pollIntervalMs?: number },
        ) => Promise<string>)
      | undefined;
    assert.equal(typeof fn, "function", "sendAndConfirmServerTxHttp must be exported");

    const payer = Keypair.generate();
    const tx = new Transaction().add(
      SystemProgram.transfer({
        fromPubkey: payer.publicKey,
        toPubkey: Keypair.generate().publicKey,
        lamports: 1_000,
      }),
    );

    let sentBytes = 0;
    let statusPolls = 0;
    const fakeConn = {
      async getLatestBlockhash() {
        return {
          blockhash: "11111111111111111111111111111111",
          lastValidBlockHeight: 900,
        };
      },
      async sendRawTransaction(raw: Buffer | Uint8Array) {
        sentBytes = raw.length;
        return "4ServerHttpSig111111111111111111111111111111";
      },
      async getSignatureStatuses() {
        statusPolls++;
        return { value: [{ confirmationStatus: "confirmed", err: null }] };
      },
      async getBlockHeight() {
        return 800;
      },
      async confirmTransaction() {
        throw new Error("WebSocket confirmTransaction must never be used on server");
      },
    };

    const sig = await fn!(fakeConn, tx, [payer], { pollIntervalMs: 5 });
    assert.equal(sig, "4ServerHttpSig111111111111111111111111111111");
    assert.ok(sentBytes > 64);
    assert.equal(statusPolls, 1);
  });

  it("resolveBasketRouteId prevents starter slug collision when a custom vault reuses a starter ticker", () => {
    const fn = (starterLib as Record<string, unknown>).resolveBasketRouteId as
      | ((params: {
          basketAddress: string;
          registryId?: string | null;
        }) => string)
      | undefined;
    assert.equal(typeof fn, "function", "resolveBasketRouteId must be exported");

    // Official starter PDA keeps short slug id
    assert.equal(
      fn!({
        basketAddress: "8HgGcxe9nYpAahr81pLXEc6bQibBZExaiUbYejqsitqb",
        registryId: "catcbl",
      }),
      "catcbl",
    );
    // User-deployed custom vault reusing symbol CATCBL (no registry entry) MUST get its unique PDA
    const customPda = "9CustomVaultPda11111111111111111111111111111";
    assert.equal(
      fn!({
        basketAddress: customPda,
        registryId: null,
      }),
      customPda,
    );
  });

  it("shouldShowStagedDraftBanner hides duplicate banner after creator launches matching ticker and enforces gates", () => {
    const fn = (basketState as Record<string, unknown>).shouldShowStagedDraftBanner as
      | ((params: {
          draft: typeof DEFAULT_BASKET_DRAFT;
          connectedAddress: string;
          deployedBaskets: Array<{ creator: string; symbol: string; vaultReady?: boolean }>;
        }) => boolean)
      | undefined;
    assert.equal(typeof fn, "function", "shouldShowStagedDraftBanner must be exported");

    const validItems = Array.from({ length: 6 }, (_, idx) => ({
      mint: `Mint${idx}111111111111111111111111111111111111`,
      symbol: `TOK${idx}`,
      name: `Token ${idx}`,
      imageUrl: null,
      standard: "spl" as const,
      decimals: 6,
      priceUsd: 1,
      marketCapUsd: 1_000_000,
      liquidityUsd: 250_000,
      volume24hUsd: 50_000,
      gtScore: 85,
      lpAdjustedTop10Pct: 18,
      verdict: "ADMIT" as const,
    }));

    const validDraft = {
      ...DEFAULT_BASKET_DRAFT,
      name: "Ramen to Lambo Basket",
      ticker: "RAMEN",
      items: validItems,
    };

    const creator = "7AfyMgbj7VjQdt9TkKQdb5GsN3gkAgkFW1ActfcBnnw8";

    // Before launch: show staged banner
    assert.equal(
      fn!({ draft: validDraft, connectedAddress: creator, deployedBaskets: [] }),
      true,
    );

    // After creator already launched ready $RAMEN vault: hide duplicate banner!
    assert.equal(
      fn!({
        draft: validDraft,
        connectedAddress: creator,
        deployedBaskets: [{ creator, symbol: "RAMEN", vaultReady: true }],
      }),
      false,
    );

    // When a constituent has REJECT verdict: hide deploy banner
    const rejectedDraft = {
      ...validDraft,
      items: validItems.map((it, i) => (i === 0 ? { ...it, verdict: "REJECT" as const } : it)),
    };
    assert.equal(
      fn!({ draft: rejectedDraft, connectedAddress: creator, deployedBaskets: [] }),
      false,
    );
  });

  it("computeMaxBurnableSharesUi handles post-fee net share balances (e.g. 4.995 after 0.10% mint fee)", () => {
    const fn = (basketState as Record<string, unknown>).computeMaxBurnableSharesUi as
      | ((rawShareBalance: string | bigint) => string | null)
      | undefined;
    assert.equal(typeof fn, "function", "computeMaxBurnableSharesUi must be exported");

    // 5.0 gross minted at 10 bps fee -> 4_995_000 raw (4.995 shares)
    assert.equal(fn!("4995000"), "4.995");
    // Full 6-decimal precision preserved (zero dust left behind on Max exit)
    assert.equal(fn!("4995055"), "4.995055");
    // Below 1.0 whole share minimum -> null
    assert.equal(fn!("999000"), null);
    // Exact integer shares -> clean string
    assert.equal(fn!("12000000"), "12");
  });

  it("enforces CSS class coverage, server HTTP tx confirmation, 1-click server faucet, wallet-scoped lending, and v2 health", () => {
    const zapFillSrc = readFileSync("app/api/devnet/v2-zap-fill/route.ts", "utf8");
    assert.equal(
      zapFillSrc.includes("encodeBool(false)"),
      false,
      "v2-zap-fill must preserve basket.redeemOnly instead of hardcoding encodeBool(false)",
    );
    const css = readFileSync("app/globals.css", "utf8");
    for (const cls of [
      "chip",
      "compose-right",
      "tray-status-line",
      "vault-stage-card",
      "open-claims-box",
      "meme-wheel-panel",
      "roi-chart-card",
      "arcade-launch-cta",
      "viral-og-preview-img",
      "vault-pro-drawer",
    ]) {
      assert.equal(
        new RegExp(`\\.${cls}\\b`).test(css),
        true,
        `Missing .${cls} style definition in app/globals.css`,
      );
    }

    const lendingSrc = readFileSync("components/lending.tsx", "utf8");
    assert.equal(
      lendingSrc.includes("ajey-lending-v1"),
      false,
      "components/lending.tsx must use wallet-scoped lending state instead of global ajey-lending-v1",
    );

    for (const apiRoute of [
      "app/api/v2/baskets/route.ts",
      "app/api/devnet/v2-zap-fill/route.ts",
      "app/api/devnet/v2-finalize-vault/route.ts",
      "app/api/devnet/v2-faucet/route.ts",
    ]) {
      const routeSrc = readFileSync(apiRoute, "utf8");
      assert.equal(
        /\bsendAndConfirmTransaction\s*\(/.test(routeSrc),
        false,
        `${apiRoute} must use HTTP-only sendAndConfirmServerTxHttp instead of WebSocket sendAndConfirmTransaction`,
      );
    }

    const faucetSrc = readFileSync("app/api/devnet/v2-faucet/route.ts", "utf8");
    assert.equal(
      faucetSrc.includes("fundedOnServer: true"),
      true,
      "v2-faucet must execute 1-click server-side Devnet funding without 4 user popups",
    );

    const healthSrc = readFileSync("app/api/health/route.ts", "utf8");
    assert.equal(
      healthSrc.includes("devnet-v2.json"),
      true,
      "/api/health must report ajey_vault_v2 deployment status from config/devnet-v2.json",
    );
  });

  it("extractSwitchedAccountAddress never falls back to stale provider.publicKey on null accountChanged payload", () => {
    const fn = (walletConn as Record<string, unknown>).extractSwitchedAccountAddress as
      | ((
          arg: unknown,
          providerPublicKey?: { toString(): string } | null,
        ) => { kind: "switched"; address: string } | { kind: "needs_reconnect" })
      | undefined;
    assert.equal(typeof fn, "function", "extractSwitchedAccountAddress must be exported");

    const stalePk = new PublicKey("7AfyMgbj7VjQdt9TkKQdb5GsN3gkAgkFW1ActfcBnnw8");
    const guardianPk = new PublicKey("5NftD3FEUCb7DvTGEnfg8evYthrmdtjDCBR7nh6q1qyV");

    // Critical bug case: Phantom emits accountChanged(null) while provider.publicKey still holds stalePk
    assert.deepEqual(fn!(null, stalePk), { kind: "needs_reconnect" });
    assert.deepEqual(fn!(undefined, stalePk), { kind: "needs_reconnect" });

    // Direct PublicKey payload from Phantom
    assert.deepEqual(fn!(guardianPk, stalePk), {
      kind: "switched",
      address: guardianPk.toBase58(),
    });

    // Direct base58 string payload from proxy/wrapper providers
    assert.deepEqual(fn!(guardianPk.toBase58(), stalePk), {
      kind: "switched",
      address: guardianPk.toBase58(),
    });

    // Wrapped { publicKey } object payload
    assert.deepEqual(fn!({ publicKey: guardianPk }, stalePk), {
      kind: "switched",
      address: guardianPk.toBase58(),
    });

    // Plain object without valid base58 toString must trigger reconnect instead of "[object Object]"
    assert.deepEqual(fn!({}, stalePk), { kind: "needs_reconnect" });
  });

  it("configures dynamic OG social preview images across app layout, vault permalinks, and Solana Blinks", async () => {
    const appLayoutSrc = readFileSync("app/(app)/layout.tsx", "utf8");
    assert.match(appLayoutSrc, /metadataBase/, "app/(app)/layout.tsx must set metadataBase");
    assert.match(appLayoutSrc, /summary_large_image/, "app/(app)/layout.tsx must enable summary_large_image");

    const vaultPageSrc = readFileSync("app/(app)/app/vaults/[id]/page.tsx", "utf8");
    assert.equal(
      /^"use client"/m.test(vaultPageSrc),
      false,
      "app/(app)/app/vaults/[id]/page.tsx must be a Server Component so generateMetadata runs SSR",
    );
    assert.match(
      vaultPageSrc,
      /export\s+async\s+function\s+generateMetadata/,
      "vault detail page must export generateMetadata",
    );
    assert.match(
      vaultPageSrc,
      /\/og\/vault\//,
      "vault detail generateMetadata must point to /og/vault/[id]",
    );

    const blinkSrc = readFileSync("app/api/actions/basket/[id]/route.ts", "utf8");
    assert.match(
      blinkSrc,
      /\/og\/vault\//,
      "Solana Blink icon must use dynamic /og/vault/[id] preview image",
    );

    const ogMod = (await import("../lib/og/vault-preview.ts")) as {
      buildStaticVaultPreview?: (idParam: string) => {
        name: string;
        symbol: string;
        constituentSymbols: string[];
        creatorFeeSplitLabel: string;
      };
    };
    assert.equal(typeof ogMod.buildStaticVaultPreview, "function");
    const catPreview = ogMod.buildStaticVaultPreview!("catcbl");
    assert.equal(catPreview.symbol, "CATCBL");
    assert.ok(catPreview.constituentSymbols.includes("POPCAT"));
  });

  it("recomputeBacktestView accurately updates weighted index ROI and median return when best or worst coin is excluded", async () => {
    const disc = (await import("../lib/coingecko/discovery.ts")) as {
      simulateBasketBacktest: typeof import("../lib/coingecko/discovery.ts").simulateBasketBacktest;
      recomputeBacktestView?: (
        summary: NonNullable<ReturnType<typeof import("../lib/coingecko/discovery.ts").simulateBasketBacktest>>,
        opts: { includeBestCoin: boolean; includeWorstCoin: boolean },
      ) => {
        includedCount: number;
        weightedIndexReturnPct: number;
        singleCoinMedianReturnPct: number;
        bestCoin: { mint: string; symbol: string; returnPct: number } | null;
        worstCoin: { mint: string; symbol: string; returnPct: number } | null;
        points: Array<{
          date: string;
          indexRoiPct: number;
          medianRoiPct: number;
          bestCoinRoiPct: number | null;
          worstCoinRoiPct: number | null;
          benchmarkRoiPct: number | null;
        }>;
      };
    };
    assert.equal(typeof disc.recomputeBacktestView, "function", "recomputeBacktestView must be exported");

    const t0 = 1_700_000_000;
    const d = 86_400;
    // 4 equal-weight coins over 3 days (0% streaming fee so math is exact):
    // MOON: +200% (100 -> 300)
    // STEADY_A: +20% (100 -> 120)
    // STEADY_B: -10% (100 -> 90)
    // RUG: -90% (100 -> 10)
    const summary = disc.simulateBasketBacktest({
      seriesByMint: {
        MOON: [
          { timestamp: t0, close: 1, volumeUsd: 100_000 },
          { timestamp: t0 + d, close: 2, volumeUsd: 150_000 },
          { timestamp: t0 + 2 * d, close: 3, volumeUsd: 250_000 },
        ],
        STEADY_A: [
          { timestamp: t0, close: 10, volumeUsd: 50_000 },
          { timestamp: t0 + d, close: 11, volumeUsd: 50_000 },
          { timestamp: t0 + 2 * d, close: 12, volumeUsd: 50_000 },
        ],
        STEADY_B: [
          { timestamp: t0, close: 10, volumeUsd: 40_000 },
          { timestamp: t0 + d, close: 9.5, volumeUsd: 40_000 },
          { timestamp: t0 + 2 * d, close: 9, volumeUsd: 40_000 },
        ],
        RUG: [
          { timestamp: t0, close: 1, volumeUsd: 30_000 },
          { timestamp: t0 + d, close: 0.3, volumeUsd: 20_000 },
          { timestamp: t0 + 2 * d, close: 0.1, volumeUsd: 10_000 },
        ],
      },
      weightsByMint: { MOON: 0.25, STEADY_A: 0.25, STEADY_B: 0.25, RUG: 0.25 },
      annualStreamingFeeRate: 0,
    });
    assert.ok(summary, "summary must be generated");

    // All 4 included: weighted index = 0.25*(+200 + 20 - 10 - 90) = +30%; median of [200, 20, -10, -90] = +5%
    const allView = disc.recomputeBacktestView!(summary!, {
      includeBestCoin: true,
      includeWorstCoin: true,
    });
    assert.equal(allView.includedCount, 4);
    assert.equal(allView.bestCoin?.mint, "MOON");
    assert.equal(allView.worstCoin?.mint, "RUG");
    assert.equal(allView.weightedIndexReturnPct, 30);
    assert.equal(allView.singleCoinMedianReturnPct, 5);
    assert.equal(allView.points[allView.points.length - 1].indexRoiPct, 30);
    assert.equal(allView.points[allView.points.length - 1].medianRoiPct, 5);

    // Exclude best coin (MOON): remaining [20, -10, -90] at 1/3 each -> (-80 / 3) = -26.67%; median = -10%
    const noBest = disc.recomputeBacktestView!(summary!, {
      includeBestCoin: false,
      includeWorstCoin: true,
    });
    assert.equal(noBest.includedCount, 3);
    assert.equal(noBest.weightedIndexReturnPct, -26.67);
    assert.equal(noBest.singleCoinMedianReturnPct, -10);

    // Exclude worst coin (RUG): remaining [200, 20, -10] at 1/3 each -> (+210 / 3) = +70%; median = +20%
    const noWorst = disc.recomputeBacktestView!(summary!, {
      includeBestCoin: true,
      includeWorstCoin: false,
    });
    assert.equal(noWorst.includedCount, 3);
    assert.equal(noWorst.weightedIndexReturnPct, 70);
    assert.equal(noWorst.singleCoinMedianReturnPct, 20);

    // Exclude both outliers: remaining [20, -10] at 1/2 each -> +5%; median = +5%
    const middleOnly = disc.recomputeBacktestView!(summary!, {
      includeBestCoin: false,
      includeWorstCoin: false,
    });
    assert.equal(middleOnly.includedCount, 2);
    assert.equal(middleOnly.weightedIndexReturnPct, 5);
    assert.equal(middleOnly.singleCoinMedianReturnPct, 5);
  });

  it("enforces pure @coingecko/coingecko-typescript SDK usage without raw fetch or manual retry loops", () => {
    const cgClientSrc = readFileSync("lib/coingecko/client.ts", "utf8");
    const cgEndpointsSrc = readFileSync("lib/coingecko/endpoints.ts", "utf8");

    assert.equal(
      /\bfetch\s*\(/.test(cgClientSrc),
      false,
      "lib/coingecko/client.ts must use @coingecko/coingecko-typescript SDK, never raw fetch()",
    );
    assert.equal(
      /\bfetch\s*\(/.test(cgEndpointsSrc),
      false,
      "lib/coingecko/endpoints.ts must use @coingecko/coingecko-typescript SDK, never raw fetch()",
    );
    assert.match(
      cgClientSrc,
      /maxRetries\s*:/,
      "Coingecko SDK client must configure built-in maxRetries instead of manual retry loops",
    );
    assert.match(cgClientSrc, /Coingecko\.RateLimitError/, "Must catch Coingecko.RateLimitError");
    assert.match(cgClientSrc, /Coingecko\.NotFoundError/, "Must catch Coingecko.NotFoundError");
    assert.match(cgClientSrc, /Coingecko\.APIError/, "Must catch Coingecko.APIError");
    assert.match(
      cgEndpointsSrc,
      /onchain\.networks\.pools\.ohlcv\.getTimeframe/,
      "endpoints.ts must invoke exact verified Coingecko SDK methods",
    );
  });

  it("eliminates dead dial.to links and maps /zap/* and /app/vaults/* in actions.json for native X cards + Blinks", () => {
    for (const file of [
      "components/lab/compose-studio.tsx",
      "components/lab/vault-desk.tsx",
      "lib/starter-indexes.ts",
    ]) {
      const src = readFileSync(file, "utf8");
      assert.equal(
        src.includes("dial.to"),
        false,
        `${file} must never generate paused third-party dial.to links`,
      );
    }

    const actionsJsonSrc = readFileSync("app/actions.json/route.ts", "utf8");
    assert.match(actionsJsonSrc, /\/zap\/\*/, "actions.json must map /zap/* to /api/actions/basket/*");
    assert.match(
      actionsJsonSrc,
      /\/app\/vaults\/\*/,
      "actions.json must map /app/vaults/* to /api/actions/basket/*",
    );

    const zapPageSrc = readFileSync("app/(app)/zap/[id]/page.tsx", "utf8");
    assert.match(
      zapPageSrc,
      /export\s+async\s+function\s+generateMetadata/,
      "/zap/[id] page must export SSR generateMetadata for X/Twitter summary_large_image cards",
    );

    assert.equal(
      starterLib.buildVaultSharePermalink("https://ajeymarkets.vercel.app", "catcbl"),
      "https://ajeymarkets.vercel.app/zap/catcbl",
      "buildVaultSharePermalink must output clean /zap/<id> link",
    );

    const css = readFileSync("app/globals.css", "utf8");
    for (const cls of [
      "direct-zap-shell",
      "direct-zap-card",
      "zap-presets-4",
      "vault-browse-grid",
      "full-carousel-frame",
      "carousel-index-card",
      "carousel-meme-list",
      "basket-dock",
      "customize-toggle-btn",
      "customize-explainer-box",
      "regime-strip",
      "ws-live-pill",
    ]) {
      assert.equal(
        new RegExp(`\\.${cls}\\b`).test(css),
        true,
        `Missing .${cls} style definition in app/globals.css`,
      );
    }
  });

  it("computeSingleSpinRotation lands any winner wedge dead-center under 12 o'clock pointer", () => {
    const fn = (basketState as Record<string, unknown>).computeSingleSpinRotation as
      | ((prev: number, idx: number, count: number, spins?: number) => number)
      | undefined;
    assert.equal(typeof fn, "function", "computeSingleSpinRotation must be exported");

    const sliceCount = 20;
    const step = 360 / sliceCount;
    let currentRot = 0;
    for (const targetIdx of [0, 3, 7, 14, 19]) {
      const nextRot = fn!(currentRot, targetIdx, sliceCount, 4);
      assert.ok(nextRot >= currentRot + 1440, "Wheel must spin at least 4 full revolutions");
      const sliceCenter = targetIdx * step + step / 2;
      const landedAngle = (((sliceCenter + nextRot) % 360) + 360) % 360;
      const distToTop = Math.min(landedAngle, 360 - landedAngle);
      assert.ok(
        distToTop < 1e-6,
        `Slice ${targetIdx} landed at ${landedAngle}deg instead of 0deg top pointer`,
      );
      currentRot = nextRot;
    }
  });

  it("Market Cap weighting enforces 24% diversification cap so 5+ memes always pass Effective N >= 4.0", () => {
    const skewed5 = [
      { mint: "Whale1", mcap: 2_500_000_000 },
      { mint: "Whale2", mcap: 1_800_000_000 },
      { mint: "Small3", mcap: 15_000_000 },
      { mint: "Small4", mcap: 10_000_000 },
      { mint: "Small5", mcap: 5_000_000 },
    ];
    const items = skewed5.map((x) => ({
      mint: x.mint,
      symbol: x.mint,
      name: x.mint,
      imageUrl: null,
      standard: "spl" as const,
      decimals: 6,
      priceUsd: 1,
      marketCapUsd: x.mcap,
      liquidityUsd: 250_000,
      volume24hUsd: 50_000,
      gtScore: 85,
      lpAdjustedTop10Pct: 18,
      verdict: "ADMIT" as const,
    }));
    const tel = basketState.computeDraftTelemetry({
      ...DEFAULT_BASKET_DRAFT,
      rule: "mcap",
      items,
    });
    assert.equal(
      tel.meetsMinEffectiveN,
      true,
      `Expected Effective N >= 4.0 for 5-coin Market Cap basket, got ${tel.effectiveCount}`,
    );
  });

  it("integrates all 5 new CoinGecko Pro SDK feeds (token OHLCV, LP events, holders chart, regime, WS G1)", () => {
    const endpointsSrc = readFileSync("lib/coingecko/endpoints.ts", "utf8");
    for (const sdkCall of [
      "onchain.networks.tokens.ohlcv.getTimeframe",
      "onchain.networks.pools.liquidityEvents.get",
      "onchain.networks.tokens.holdersChart.get",
      "sdk.global.get",
      "sdk.global.getFearAndGreedChart",
      "sdk.search.trending.get",
      "sdk.news.get",
    ]) {
      assert.equal(
        endpointsSrc.includes(sdkCall),
        true,
        `endpoints.ts must call verified CoinGecko SDK method: ${sdkCall}`,
      );
    }

    const streamSrc = readFileSync("app/api/cg/stream/route.ts", "utf8");
    assert.match(streamSrc, /wss:\/\/stream\.coingecko\.com\/v1/, "stream route must connect to CoinGecko WS");
    assert.match(streamSrc, /OnchainSimpleTokenPrice/, "stream route must subscribe to G1 channel");

    const composeSrc = readFileSync("components/lab/compose-studio.tsx", "utf8");
    assert.equal(
      composeSrc.includes("Spin Lucky 8 Basket"),
      false,
      "Spin wheel must land on 1 random meme, not autoselect 8 coins",
    );
  });

  it("computeCoverflowOffset computes exact circular wraparound slots and Discover preserves drawing layout order", () => {
    const fn = (basketState as Record<string, unknown>).computeCoverflowOffset as
      | ((index: number, activeIndex: number, count: number) => number)
      | undefined;
    assert.equal(typeof fn, "function", "computeCoverflowOffset must be exported");

    // 6-card ring centered at index 0 -> symmetric -2, -1, 0, +1, +2 + backstage +3
    assert.deepEqual(
      [0, 1, 2, 3, 4, 5].map((i) => fn!(i, 0, 6)),
      [0, 1, 2, 3, -2, -1],
    );
    // Wraparound at last index 5 -> index 0 becomes right flank (+1), index 4 becomes left flank (-1)
    assert.deepEqual(
      [0, 1, 2, 3, 4, 5].map((i) => fn!(i, 5, 6)),
      [1, 2, 3, -2, -1, 0],
    );
    // 3-card ring centered at 1 -> left (-1), center (0), right (+1)
    assert.deepEqual(
      [0, 1, 2].map((i) => fn!(i, 1, 3)),
      [-1, 0, 1],
    );

    const discSrc = readFileSync("components/lab/discover-metas.tsx", "utf8");
    const idxPos = discSrc.indexOf("<h2>Ready-to-Trade Meme Indexes</h2>");
    const runPos = discSrc.indexOf("<h2>Breakout Runners</h2>");
    const narPos = discSrc.indexOf("<h2>Trending Solana Narratives</h2>");
    assert.ok(idxPos > 0 && runPos > idxPos && narPos > runPos, "Breakout Runners must sit between Ready-to-Trade Indexes and Trending Solana Narratives");
    assert.match(discSrc, /<GlowSemiRing\s+curve="dome"/, "Upper glowy semi-ring dome must frame Breakout Runners");
    assert.match(discSrc, /<GlowSemiRing\s+curve="cradle"/, "Lower glowy semi-ring cradle must frame carousels");
    assert.match(discSrc, /RunnerMemeCard/, "Breakout Runners must render logo-first meme cards");

    const css = readFileSync("app/globals.css", "utf8");
    for (const cls of [
      "coverflow-shell",
      "coverflow-stage",
      "coverflow-slot",
      "glow-semiring",
      "runners-orbital-section",
      "runner-meme-card",
      "runner-logo-halo",
      "runner-add-cta",
      "logout-landing-btn",
      "ticker-headsup-banner",
      "dash-kpi-grid",
      "admin-portal-root",
      "admin-roles-grid",
    ]) {
      assert.equal(
        new RegExp(`\\.${cls}\\b`).test(css),
        true,
        `Missing .${cls} style definition in app/globals.css`,
      );
    }
  });

  it("enforces SOL-in/SOL-out trade flow, SOL creator fees, OG crawler allowlist, unique names, Dashboard & separate /admin", () => {
    // 1. robots.txt allows social preview crawlers to fetch OG images
    const robotsSrc = readFileSync("app/robots.ts", "utf8");
    assert.match(robotsSrc, /\/og\//, "robots.ts must allow /og/ for Twitterbot & WhatsApp");
    assert.match(robotsSrc, /\/api\/og\//, "robots.ts must allow /api/og/");

    // 2. OG card renderer sets explicit Content-Length and non-wrapping Zap SOL button
    const ogRenderSrc = readFileSync("lib/og/render-vault-card.tsx", "utf8");
    assert.match(ogRenderSrc, /Content-Length/, "OG image must return Content-Length for WhatsApp/X");
    assert.match(ogRenderSrc, /flexShrink:\s*0/, "Zap SOL CTA pill must not squish/wrap in Satori");

    // 3. Buyer-focused X share copy (no creator fee bragging) & 30+ unique spin names
    const xUrl = starterLib.buildVaultXShareUrl({
      name: "Cat Cabal",
      symbol: "CATCBL",
      constituentCount: 6,
      permalink: "https://ajeymarkets.vercel.app/zap/catcbl",
    });
    const decodedX = decodeURIComponent(xUrl);
    assert.equal(decodedX.includes("earning 60%"), false, "X share text must focus on buyer CTA");
    assert.match(decodedX, /Zap in with SOL/i);
    assert.ok(starterLib.MEME_NAME_SPINNER_POOL.length >= 30, "Spin pool must have >= 30 varied names");
    assert.equal(starterLib.normalizeIndexName("  Larper   to Lambo "), "larper to lambo");
    assert.equal(starterLib.suggestTickerFromName("Solana Rocket Club"), "SRC");

    // 4. Atomic SOL-out sell & SOL creator fee claim routes use HTTP-only confirmation
    for (const route of [
      "app/api/devnet/v2-zap-sell/route.ts",
      "app/api/devnet/v2-claim-creator-sol/route.ts",
      "lib/server/v2-unwind.ts",
    ]) {
      const src = readFileSync(route, "utf8");
      assert.equal(
        /\bsendAndConfirmTransaction\s*\(/.test(src),
        false,
        `${route} must not call WebSocket sendAndConfirmTransaction`,
      );
    }

    // 5. VaultDesk focuses purely on SOL-in / SOL-out (zero Atomic Mint / Faucet clutter)
    const vaultDeskSrc = readFileSync("components/lab/vault-desk.tsx", "utf8");
    assert.equal(vaultDeskSrc.includes("Atomic Mint"), false, "Atomic Mint must be removed from VaultDesk");
    assert.equal(vaultDeskSrc.includes("Devnet Faucet"), false, "Devnet Faucet must be removed from VaultDesk");
    assert.match(vaultDeskSrc, /\/api\/devnet\/v2-zap-sell/, "VaultDesk Sell must call atomic SOL-out route");

    // 6. Navigation: Dashboard replaces Security, Sandbox removed, Logout/Home exits to "/"
    const shellSrc = readFileSync("components/app/app-shell.tsx", "utf8");
    assert.equal(shellSrc.includes("/app/sandbox"), false, "Sandbox link must be removed from AppShell");
    assert.match(shellSrc, /\/app\/dashboard/, "AppShell must link to /app/dashboard");
    assert.match(shellSrc, /logoutToLanding/, "AppShell must provide logout back to landing page");

    // 7. Separate /admin console exists outside (app) and never ghost-reconnects after Sign Out
    const adminSrc = readFileSync("components/admin/admin-portal.tsx", "utf8");
    assert.match(adminSrc, /Emergency Mint Pause/, "/admin portal must host Emergency Mint Pause");
    assert.match(adminSrc, /5 Separated Role Keys/, "/admin portal must host 5 Separated Role Keys");
    assert.match(
      adminSrc,
      /if\s*\(!address\)\s*return;\s*\r?\n\s*const kind = walletKindRef\.current;\s*\r?\n\s*if\s*\(!kind\)\s*return;/,
      "AdminPortal must skip focus/poll wallet sync after explicit Sign Out",
    );
    assert.equal(
      adminSrc.includes("walletKindRef.current ?? \"Phantom\""),
      false,
      "AdminPortal must never fall back to Phantom reconnect when signed out",
    );
  });

  it("fixes landing hero audio toggle (no restart + click video), single pink Enter app cover CTA, and Approach A dual-track How It Works", () => {
    const heroPlayerSrc = readFileSync("components/landing/hero-player.ts", "utf8");
    assert.match(
      heroPlayerSrc,
      /const shouldRestart = video\.ended;/,
      "Unmuting mid-video must not force video.currentTime = 0 (only restart if video already ended)",
    );
    assert.match(
      heroPlayerSrc,
      /hero\.addEventListener\("click"/,
      "Clicking the hero video canvas must toggle mute/unmute",
    );

    const heroSrc = readFileSync("components/landing/hero.tsx", "utf8");
    assert.equal(
      heroSrc.includes("copy.hero.playTape"),
      false,
      "Play tape button must be removed from the hero cover actions",
    );
    assert.match(
      heroSrc,
      /className=\{s\.coverPrimary\}/,
      "Enter app must occupy the primary pink cover pill",
    );

    const howSrc = readFileSync("components/landing/how-it-works.tsx", "utf8");
    assert.match(howSrc, /trackInvest/, "How It Works must render Path 1 (Invest SOL in a meme basket)");
    assert.match(howSrc, /trackCreate/, "How It Works must render Path 2 (Create your own & earn 60%)");
    assert.match(howSrc, /PAID IN SOL/, "Creator payout visual must highlight 60% paid in SOL");
    assert.equal(howSrc.includes("250svh"), false, "How It Works must remove the slow 250svh scroll pin");

    const copySrc = readFileSync("lib/landing/copy.ts", "utf8");
    assert.equal(copySrc.includes("atomic mint"), false, "Landing copy must not mention removed atomic mint");
    assert.equal(copySrc.includes("2-step redeem"), false, "Landing copy must not mention removed 2-step redeem");

    const css = readFileSync("app/globals.css", "utf8");
    assert.match(
      css,
      /@media\s*\(max-width:\s*760px\)\s*\{\s*\.app-header\s*\{[\s\S]*?height:\s*auto;[\s\S]*?margin-bottom:\s*0;/,
      "Mobile .app-header must use height: auto and margin-bottom: 0 so wrapped nav/tools never clip .direct-zap-topbar",
    );
  });
});
