import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PublicKey } from "@solana/web3.js";
import {
  buildWalletScopedStorageKey,
  computeSafeSupplyCapWholeShares,
  confirmSignatureHttp,
  getMultipleAccountsInfoChunked,
  withSigningTimeout,
} from "../lib/solana/tx-executor.ts";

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
});
