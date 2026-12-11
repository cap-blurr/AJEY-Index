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
});
