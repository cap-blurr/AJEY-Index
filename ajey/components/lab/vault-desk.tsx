"use client";

import { Buffer } from "buffer";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowRight,
  Check,
  Copy,
  ExternalLink,
  Flame,
  Layers,
  RefreshCw,
  Share2,
  ShieldCheck,
  Sparkles,
  Zap,
} from "lucide-react";
import {
  AddressLookupTableAccount,
  Connection,
  PublicKey,
  Transaction,
  VersionedTransaction,
} from "@solana/web3.js";
import { HostBubble } from "@/components/app/hosts";
import {
  ApiXrayInspector,
  CoinGeckoAttribution,
  type XrayTraceItem,
} from "./attribution";
import {
  computeDraftTelemetry,
  formatCompactUsd,
  MIN_BASKET_CONSTITUENTS,
  type BasketDraft,
} from "./basket-state";
import {
  SHARE_SCALE,
  TIER_CREATOR_STATIC,
  buildBurnForClaimIx,
  buildClaimConstituentsIx,
  buildCreateBasketIx,
  buildDistributeFeesIx,
  buildMintBasketIx,
  buildOpenZapOrderIx,
  buildWithdrawExpiredZapIx,
  finalizeUnsignedTx,
  finalizeVersionedTx,
  type DecodedBasket,
  type V2TestMintMeta,
} from "@/lib/solana/vault-v2";
import { formatSolanaTxError } from "@/lib/solana/wallet-connector";
import {
  buildVaultSharePermalink,
  buildVaultXShareUrl,
} from "@/lib/starter-indexes";

type SignableTx = Transaction | VersionedTransaction;

type Props = {
  address: string;
  xray: boolean;
  draft: BasketDraft;
  focusVaultQuery?: string;
  onConnectWallet: () => void;
  signTransaction: <T extends SignableTx>(tx: T) => Promise<T>;
  onOpenLegacyLending?: () => void;
  onNotify: (msg: string) => void;
};

type EnrichedConstituent = {
  mint: string;
  vaultAta: string;
  symbol: string;
  name: string;
  mainnetMint: string | null;
  baseUnits: string;
  decimals: number;
  isToken2022: boolean;
  writtenOff: boolean;
  priceUsd: number;
  liquidityUsd: number;
  sliceUsd: number;
};

type ApiBasket = {
  id: string;
  address: string;
  creator: string;
  basketId: string;
  tier: number;
  tierLabel: string;
  name: string;
  symbol: string;
  metaTag: string;
  tagline?: string;
  vibeBadge?: string;
  shareMint: string;
  altAddress: string | null;
  redeemOnly: boolean;
  mintFeeBps: number;
  redeemFeeBps: number;
  streamingFeeBps: number;
  kScale: string;
  kMultiplier: number;
  dailyDecay1e18: string;
  lastFeeDay: string;
  mintedShareSupply: string;
  pendingFeeShares: string;
  harvestedCreatorFeeShares?: string;
  harvestedTreasuryFeeShares?: string;
  effectiveShareSupply: string;
  supplyCap: string;
  capExpiresAt: number;
  unitsNonce: string;
  navPerShareUsd: number;
  return24hPct?: number;
  tvlUsd: number;
  cumulativeVaultVolumeUsd?: number;
  creatorTotalEarnedUsd?: number;
  coingeckoDepthCapUsd: number;
  txAccountCount: number;
  userShareBalance: string;
  constituents: EnrichedConstituent[];
};

type ApiV2State = {
  deployed: boolean;
  network: "devnet";
  programId: string;
  solPriceUsd?: number;
  sharedMintAltAddress?: string | null;
  deployerAddress?: string;
  configPda: string | null;
  config: {
    admin: string;
    guardian: string;
    riskKeeper: string;
    treasury: string;
    zapProtocolFeeBps: number;
    maxZapHostFeeBps: number;
    maxBasketFeeBps: number;
    maxStreamingFeeBps: number;
    creatorFeeShareBps: number;
    mintPaused: boolean;
  } | null;
  hostFeeRecipient: string;
  hostFeeBps: number;
  baskets: ApiBasket[];
  testMints: V2TestMintMeta[];
  userSolLamports: string;
  userConstituentBalances: Record<string, string>;
  userClaims: Array<{
    address: string;
    basket: string;
    claimNonce: string;
    claimedBitmap: number;
    owedAmounts: string[];
  }>;
  userZaps: Array<{
    address: string;
    basket: string;
    orderId: string;
    lamportsEscrowed: string;
    startSharesOut: string;
    minSharesOut: string;
    openedAt: number;
    expiresAt: number;
  }>;
  _xray?: XrayTraceItem[];
};

type TxJournalItem = {
  signature: string;
  label: string;
  timestamp: number;
};

function toDecodedBasket(b: ApiBasket): DecodedBasket {
  return {
    address: b.address,
    creator: b.creator,
    basketId: BigInt(b.basketId),
    tier: b.tier,
    bump: 0,
    shareBump: 0,
    redeemOnly: b.redeemOnly,
    mintFeeBps: b.mintFeeBps,
    redeemFeeBps: b.redeemFeeBps,
    streamingFeeBps: b.streamingFeeBps,
    name: b.name,
    symbol: b.symbol,
    metaTag: b.metaTag,
    shareMint: b.shareMint,
    kScale: BigInt(b.kScale),
    dailyDecay1e18: BigInt(b.dailyDecay1e18),
    lastFeeDay: BigInt(b.lastFeeDay),
    pendingFeeShares: BigInt(b.pendingFeeShares),
    unitsNonce: BigInt(b.unitsNonce),
    supplyCap: BigInt(b.supplyCap),
    capExpiresAt: b.capExpiresAt,
    constituents: b.constituents.map((c) => ({
      mint: c.mint,
      vaultAta: c.vaultAta,
      baseUnits: BigInt(c.baseUnits),
      decimals: c.decimals,
      isToken2022: c.isToken2022,
      writtenOff: c.writtenOff,
    })),
  };
}

function formatShares(raw: string | bigint): string {
  const n = Number(BigInt(raw)) / Number(SHARE_SCALE);
  return n.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 4,
  });
}

function formatExpiryCountdown(expiresAtSec: number, nowMs: number): string {
  const diffSec = Math.floor(expiresAtSec - nowMs / 1000);
  if (diffSec <= 0) return "Expired (fails closed)";
  const hrs = Math.floor(diffSec / 3600);
  const mins = Math.floor((diffSec % 3600) / 60);
  return `${hrs}h ${mins}m remaining`;
}

export default function VaultDesk({
  address,
  xray,
  draft,
  focusVaultQuery,
  onConnectWallet,
  signTransaction,
  onOpenLegacyLending,
  onNotify,
}: Props) {
  const [state, setState] = useState<ApiV2State | null>(null);
  const [selectedAddress, setSelectedAddress] = useState<string>("");
  const [door, setDoor] = useState<"zap" | "mint" | "redeem">("zap");
  const [zapSol, setZapSol] = useState("0.25");
  const [shareInput, setShareInput] = useState("10");
  const [loading, setLoading] = useState(true);
  const [busyPhase, setBusyPhase] = useState("");
  const [error, setError] = useState("");
  const [copiedBlink, setCopiedBlink] = useState(false);
  const [copiedShareLink, setCopiedShareLink] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [txLog, setTxLog] = useState<TxJournalItem[]>([]);
  const submittingRef = useRef(false);

  const loadState = useCallback(async () => {
    setLoading(true);
    try {
      const qs = address ? `?owner=${encodeURIComponent(address)}` : "";
      const res = await fetch(`/api/v2/baskets${qs}`, { cache: "no-store" });
      const json = (await res.json()) as ApiV2State & { error?: string };
      if (!res.ok) throw new Error(json.error || "Unable to fetch v2 vault state.");
      setState(json);
      setSelectedAddress((prev) => {
        if (focusVaultQuery) {
          const q = focusVaultQuery.trim().toLowerCase();
          const matched = json.baskets.find(
            (b) =>
              b.address.toLowerCase() === q ||
              b.symbol.toLowerCase() === q ||
              b.id.toLowerCase() === q,
          );
          if (matched) return matched.address;
        }
        if (prev && json.baskets.some((b) => b.address === prev)) return prev;
        return json.baskets[0]?.address ?? "";
      });
      setError("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load devnet vaults.");
    } finally {
      setLoading(false);
    }
  }, [address, focusVaultQuery]);

  useEffect(() => {
    const t = setTimeout(() => {
      void loadState();
    }, 0);
    const iv = setInterval(() => setNowMs(Date.now()), 10_000);
    return () => {
      clearTimeout(t);
      clearInterval(iv);
    };
  }, [loadState]);

  const selectedBasket = useMemo(
    () => state?.baskets.find((b) => b.address === selectedAddress) ?? state?.baskets[0] ?? null,
    [state, selectedAddress],
  );

  function recordSig(signature: string, label: string) {
    setTxLog((prev) => [{ signature, label, timestamp: Date.now() }, ...prev].slice(0, 8));
  }

  function makeRpcConnection() {
    return new Connection(`${window.location.origin}/api/rpc`, {
      commitment: "confirmed",
      disableRetryOnRateLimit: true,
    });
  }

  async function signAndSendLegacy(
    connection: Connection,
    tx: Transaction,
    lastValidBlockHeight: number,
    label: string,
  ): Promise<string> {
    const signed = await signTransaction(tx);
    const raw = signed.serialize();
    const sig = await connection.sendRawTransaction(raw, {
      skipPreflight: false,
      maxRetries: 3,
    });
    await connection.confirmTransaction(
      {
        signature: sig,
        blockhash: tx.recentBlockhash!,
        lastValidBlockHeight,
      },
      "confirmed",
    );
    recordSig(sig, label);
    return sig;
  }

  async function signAndSendVersioned(
    connection: Connection,
    vtx: VersionedTransaction,
    lastValidBlockHeight: number,
    label: string,
  ): Promise<string> {
    const signed = await signTransaction(vtx);
    const raw = signed.serialize();
    const sig = await connection.sendRawTransaction(raw, {
      skipPreflight: false,
      maxRetries: 3,
    });
    await connection.confirmTransaction(
      {
        signature: sig,
        blockhash: signed.message.recentBlockhash,
        lastValidBlockHeight,
      },
      "confirmed",
    );
    recordSig(sig, label);
    return sig;
  }

  async function handleZapSol() {
    if (submittingRef.current) return;
    if (!address) return onConnectWallet();
    if (!selectedBasket || !state) return;

    const solVal = Number(zapSol);
    if (!Number.isFinite(solVal) || solVal < 0.01 || solVal > 25) {
      setError("Enter a Devnet SOL amount between 0.01 and 25 SOL.");
      return;
    }

    submittingRef.current = true;
    setError("");
    setBusyPhase("Opening decaying-quote SOL Zap escrow on Devnet…");
    try {
      const connection = makeRpcConnection();
      const buyer = new PublicKey(address);
      const lamportsIn = BigInt(Math.round(solVal * 1_000_000_000));
      const liveSolUsd = state.solPriceUsd && state.solPriceUsd > 1 ? state.solPriceUsd : 155;
      const netUsd = solVal * liveSolUsd * 0.995;
      const nav = Math.max(selectedBasket.navPerShareUsd, 0.01);
      const startShares = BigInt(
        Math.max(1_000_000, Math.round((netUsd / nav) * Number(SHARE_SCALE))),
      );
      const minShares = (startShares * 9_800n) / 10_000n;
      const orderId = BigInt(Date.now());

      const { ix, zapOrderPda } = buildOpenZapOrderIx({
        buyer,
        basketPda: new PublicKey(selectedBasket.address),
        hostFeeRecipient: new PublicKey(state.hostFeeRecipient),
        orderId,
        lamportsIn,
        startSharesOut: startShares,
        minSharesOut: minShares,
        durationSeconds: 300,
        hostFeeBps: state.hostFeeBps ?? 30,
      });

      const built = await finalizeUnsignedTx(connection, buyer, [ix]);
      await signAndSendLegacy(
        connection,
        built.transaction,
        built.lastValidBlockHeight,
        `Open Zap (${solVal} SOL -> ${selectedBasket.symbol})`,
      );

      setBusyPhase("Keeper filling Zap order from share inventory on Devnet…");
      const fillRes = await fetch("/api/devnet/v2-zap-fill", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kind: "fill-zap",
          zapOrderPda: zapOrderPda.toBase58(),
        }),
      });
      const fillJson = (await fillRes.json()) as {
        ok?: boolean;
        signature?: string;
        sharesDelivered?: string;
        error?: string;
      };
      if (fillRes.ok && fillJson.signature) {
        recordSig(
          fillJson.signature,
          `Keeper Fill Zap (${formatShares(fillJson.sharesDelivered ?? "0")} ${selectedBasket.symbol})`,
        );
        onNotify(
          `Zap filled on Solana Devnet: +${formatShares(fillJson.sharesDelivered ?? "0")} ${selectedBasket.symbol} shares.`,
        );
      } else {
        onNotify(
          "Zap order escrowed on Devnet. Keeper inventory did not auto-fill; order stays claimable or refundable after 5m.",
        );
      }
      await loadState();
    } catch (e) {
      setError(formatSolanaTxError(e));
    } finally {
      setBusyPhase("");
      submittingRef.current = false;
    }
  }

  async function handleJudgeFaucet() {
    if (submittingRef.current) return;
    if (!address) return onConnectWallet();
    if (!selectedBasket) return;

    submittingRef.current = true;
    setError("");
    setBusyPhase("Preparing Judge Devnet constituent faucet batch…");
    try {
      const connection = makeRpcConnection();
      const res = await fetch("/api/devnet/v2-faucet", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          address,
          basketPda: selectedBasket.address,
          sharesTarget: Math.max(25, Number(shareInput) || 25),
        }),
      });
      const json = (await res.json()) as {
        transactions?: string[];
        lastValidBlockHeight?: number;
        constituentsFunded?: number;
        error?: string;
      };
      if (!res.ok || !json.transactions?.length) {
        throw new Error(json.error || "Faucet unavailable.");
      }

      for (let i = 0; i < json.transactions.length; i++) {
        setBusyPhase(
          `Approve faucet batch ${i + 1}/${json.transactions.length} in wallet…`,
        );
        const tx = Transaction.from(Buffer.from(json.transactions[i], "base64"));
        await signAndSendLegacy(
          connection,
          tx,
          json.lastValidBlockHeight!,
          `Devnet Faucet (${i + 1}/${json.transactions.length})`,
        );
      }
      onNotify(
        `Funded all ${json.constituentsFunded} ${selectedBasket.symbol} test constituents (SPL + Token-2022) on Devnet.`,
      );
      await loadState();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Faucet funding failed.");
    } finally {
      setBusyPhase("");
      submittingRef.current = false;
    }
  }

  async function handleAtomicMint() {
    if (submittingRef.current) return;
    if (!address) return onConnectWallet();
    if (!selectedBasket) return;

    const whole = Number(shareInput);
    if (!Number.isFinite(whole) || whole < 1 || whole > 5_000) {
      setError("Minimum atomic mint is 1.0 whole share.");
      return;
    }

    submittingRef.current = true;
    setError("");
    setBusyPhase(`Building ${selectedBasket.constituents.length}-constituent atomic mint…`);
    try {
      const connection = makeRpcConnection();
      const userPk = new PublicKey(address);
      const decoded = toDecodedBasket(selectedBasket);
      const grossShares = BigInt(Math.round(whole * Number(SHARE_SCALE)));
      const { preIxs, ix } = buildMintBasketIx({
        user: userPk,
        basket: decoded,
        grossShares,
      });

      if (selectedBasket.constituents.length > 8 && selectedBasket.altAddress) {
        const altRes = await connection.getAddressLookupTable(
          new PublicKey(selectedBasket.altAddress),
        );
        const tables: AddressLookupTableAccount[] = altRes.value
          ? [altRes.value]
          : [];
        const builtV0 = await finalizeVersionedTx(
          connection,
          userPk,
          [...preIxs, ix],
          tables,
        );
        setBusyPhase("Approve 20-token v0 atomic mint in wallet…");
        await signAndSendVersioned(
          connection,
          builtV0.transaction,
          builtV0.lastValidBlockHeight,
          `Atomic Mint ${whole} ${selectedBasket.symbol}`,
        );
      } else {
        const built = await finalizeUnsignedTx(connection, userPk, [...preIxs, ix]);
        setBusyPhase("Approve in-kind atomic mint in wallet…");
        await signAndSendLegacy(
          connection,
          built.transaction,
          built.lastValidBlockHeight,
          `Atomic Mint ${whole} ${selectedBasket.symbol}`,
        );
      }

      onNotify(
        `Minted ${whole} ${selectedBasket.symbol} shares atomically across ${selectedBasket.constituents.length} constituents.`,
      );
      await loadState();
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : "Atomic mint failed. Claim test tokens from the Faucet first.",
      );
    } finally {
      setBusyPhase("");
      submittingRef.current = false;
    }
  }

  async function handleBurnAndClaim() {
    if (submittingRef.current) return;
    if (!address) return onConnectWallet();
    if (!selectedBasket) return;

    const whole = Number(shareInput);
    if (!Number.isFinite(whole) || whole < 1) {
      setError("Minimum burn size is 1.0 whole share.");
      return;
    }

    submittingRef.current = true;
    setError("");
    setBusyPhase("Step 1: Burning shares for unconditional RedemptionClaim…");
    try {
      const connection = makeRpcConnection();
      const redeemerPk = new PublicKey(address);
      const decoded = toDecodedBasket(selectedBasket);
      const burnShares = BigInt(Math.round(whole * Number(SHARE_SCALE)));
      const claimNonce = BigInt(Date.now());

      const burn = buildBurnForClaimIx({
        redeemer: redeemerPk,
        basket: decoded,
        burnShares,
        claimNonce,
      });

      const builtBurn = await finalizeUnsignedTx(connection, redeemerPk, [burn.ix]);
      await signAndSendLegacy(
        connection,
        builtBurn.transaction,
        builtBurn.lastValidBlockHeight,
        `Burn ${whole} ${selectedBasket.symbol}`,
      );

      // Step 2: Claim constituents in safe batches of 6 so each tx fits <1232B
      const allIndices = decoded.constituents
        .map((c, idx) => (c.writtenOff ? -1 : idx))
        .filter((idx) => idx >= 0);
      const CHUNK = 6;
      for (let i = 0; i < allIndices.length; i += CHUNK) {
        const batchIdx = allIndices.slice(i, i + CHUNK);
        setBusyPhase(
          `Step 2: Claiming constituent slices ${i + 1}–${Math.min(i + CHUNK, allIndices.length)} of ${allIndices.length}…`,
        );
        const claimStep = buildClaimConstituentsIx({
          caller: redeemerPk,
          redeemer: redeemerPk,
          basket: decoded,
          claimPda: burn.claimPda,
          indices: batchIdx,
        });
        const builtClaim = await finalizeUnsignedTx(connection, redeemerPk, [
          ...claimStep.ataInitIxs,
          claimStep.ix,
        ]);
        await signAndSendLegacy(
          connection,
          builtClaim.transaction,
          builtClaim.lastValidBlockHeight,
          `Claim Slices (${i + 1}–${Math.min(i + CHUNK, allIndices.length)})`,
        );
      }

      onNotify(
        `Burned ${whole} ${selectedBasket.symbol} and claimed all ${allIndices.length} constituent slices + rent refund.`,
      );
      await loadState();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Burn-then-claim failed.");
    } finally {
      setBusyPhase("");
      submittingRef.current = false;
    }
  }

  async function handleDeployDraftVault() {
    if (submittingRef.current) return;
    if (!address) return onConnectWallet();
    if (!state || !state.testMints.length) return;
    if (draft.items.length < MIN_BASKET_CONSTITUENTS) {
      setError(`Stage at least ${MIN_BASKET_CONSTITUENTS} tokens in Discover or Compose first.`);
      return;
    }

    submittingRef.current = true;
    setError("");
    setBusyPhase("Deploying custom CreatorStatic Vault (60/40 split) on Devnet…");
    try {
      const connection = makeRpcConnection();
      const creatorPk = new PublicKey(address);
      const telemetry = computeDraftTelemetry(draft);

      // Map staged items onto verified devnet test mints (up to 20 coins) with normalized live CoinGecko weights
      const livePxByDevnet = new Map<string, number>();
      for (const b of state.baskets) {
        for (const c of b.constituents) {
          if (c.priceUsd > 0) livePxByDevnet.set(c.mint, c.priceUsd);
        }
      }

      const usedDevnet = new Set<string>();
      const count = Math.min(draft.items.length, 20, state.testMints.length);
      const paired: Array<{ draftMint: string; draftPrice: number; tm: V2TestMintMeta }> = [];

      for (let i = 0; i < count; i++) {
        const item = draft.items[i];
        const exact = state.testMints.find(
          (tm) =>
            !usedDevnet.has(tm.mint) &&
            (tm.mainnetMint === item.mint ||
              tm.symbol.toUpperCase() === item.symbol.toUpperCase()),
        );
        const fallback = state.testMints.find((tm) => !usedDevnet.has(tm.mint));
        const chosen = exact ?? fallback;
        if (chosen) {
          usedDevnet.add(chosen.mint);
          paired.push({ draftMint: item.mint, draftPrice: item.priceUsd, tm: chosen });
        }
      }

      const rawWeights = paired.map(
        (p) => telemetry.weightsByMint[p.draftMint] || 1 / paired.length,
      );
      const weightSum = rawWeights.reduce((s, w) => s + w, 0) || 1;

      const basketId = BigInt(Date.now());
      const constituents = paired.map((p, idx) => {
        const w = rawWeights[idx] / weightSum;
        const px = Math.max(
          livePxByDevnet.get(p.tm.mint) ?? p.tm.referencePriceUsd,
          0.000001,
        );
        const rawUnits = Math.max(100, Math.round(((1.0 * w) / px) * 10 ** p.tm.decimals));
        return {
          mint: new PublicKey(p.tm.mint),
          baseUnits: BigInt(rawUnits),
          isToken2022: p.tm.isToken2022,
        };
      });

      const capWhole = BigInt(
        Math.max(5_000, Math.min(25_000, Math.round(telemetry.capacityCapUsd || 25_000))),
      );
      const created = buildCreateBasketIx({
        creator: creatorPk,
        basketId,
        tier: TIER_CREATOR_STATIC,
        name: draft.name.slice(0, 32) || "Custom Meta Index",
        symbol: draft.ticker.slice(0, 10) || "META",
        metaTag: draft.metaTag.slice(0, 24) || "custom-meta",
        mintFeeBps: Math.min(50, Math.max(0, draft.mintFeeBps)),
        redeemFeeBps: Math.min(50, Math.max(0, draft.mintFeeBps)),
        streamingFeeBps: Math.min(500, Math.max(0, draft.streamingFeeBps)),
        initialSupplyCapShares: capWhole * SHARE_SCALE,
        constituents,
      });

      if (constituents.length <= 8) {
        const built = await finalizeUnsignedTx(connection, creatorPk, [
          created.ix,
          ...created.ataInitIxs,
        ]);
        await signAndSendLegacy(
          connection,
          built.transaction,
          built.lastValidBlockHeight,
          `Deploy Vault ${draft.ticker} (${constituents.length} coins)`,
        );
      } else {
        const altAddr =
          state.sharedMintAltAddress ?? "5SDXjCASn5DWspbXmuo53k4vy9xUxPZWYH77t4nCxjFn";
        const altRes = await connection.getAddressLookupTable(new PublicKey(altAddr));
        const tables: AddressLookupTableAccount[] = altRes.value ? [altRes.value] : [];
        const builtV0 = await finalizeVersionedTx(
          connection,
          creatorPk,
          [created.ix],
          tables,
        );
        await signAndSendVersioned(
          connection,
          builtV0.transaction,
          builtV0.lastValidBlockHeight,
          `Deploy Vault ${draft.ticker} (${constituents.length} coins)`,
        );
        for (let i = 0; i < created.ataInitIxs.length; i += 8) {
          const ataBatch = await finalizeUnsignedTx(
            connection,
            creatorPk,
            created.ataInitIxs.slice(i, i + 8),
          );
          await signAndSendLegacy(
            connection,
            ataBatch.transaction,
            ataBatch.lastValidBlockHeight,
            `Init Vault ATAs (${i + 1}–${Math.min(i + 8, created.ataInitIxs.length)})`,
          );
        }
      }

      onNotify(
        `Deployed ${draft.name} (${draft.ticker}) to Solana Devnet at ${created.basketPda.toBase58().slice(0, 8)}…`,
      );
      setSelectedAddress(created.basketPda.toBase58());
      await loadState();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Vault deployment failed.");
    } finally {
      setBusyPhase("");
      submittingRef.current = false;
    }
  }

  async function handleRefreshDepthCap() {
    if (submittingRef.current || !selectedBasket) return;
    submittingRef.current = true;
    setError("");
    setBusyPhase("Querying CoinGecko 2% pool depth & posting cap heartbeat on Devnet…");
    try {
      const res = await fetch("/api/devnet/v2-zap-fill", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kind: "refresh-cap",
          basketPda: selectedBasket.address,
        }),
      });
      const json = (await res.json()) as {
        signature?: string;
        newSupplyCapShares?: number;
        impliedDepthCapUsd?: number;
        error?: string;
      };
      if (!res.ok || !json.signature) {
        throw new Error(json.error || "Risk keeper refresh failed.");
      }
      recordSig(
        json.signature,
        `CoinGecko Risk Cap Heartbeat ($${(json.impliedDepthCapUsd ?? 0).toLocaleString()})`,
      );
      onNotify(
        `Posted CoinGecko 2% depth cap ($${(json.impliedDepthCapUsd ?? 0).toLocaleString()}) to ${selectedBasket.symbol} for 24h.`,
      );
      await loadState();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Risk keeper refresh failed.");
    } finally {
      setBusyPhase("");
      submittingRef.current = false;
    }
  }

  async function handleDistributeFees() {
    if (submittingRef.current) return;
    if (!address) return onConnectWallet();
    if (!selectedBasket || !state?.config) return;

    submittingRef.current = true;
    setError("");
    setBusyPhase("Minting accrued fee shares (60/40 splitter)…");
    try {
      const connection = makeRpcConnection();
      const callerPk = new PublicKey(address);
      const decoded = toDecodedBasket(selectedBasket);
      const dist = buildDistributeFeesIx({
        caller: callerPk,
        basket: decoded,
        treasury: new PublicKey(state.config.treasury),
      });
      const built = await finalizeUnsignedTx(connection, callerPk, [
        ...dist.preIxs,
        dist.ix,
      ]);
      await signAndSendLegacy(
        connection,
        built.transaction,
        built.lastValidBlockHeight,
        `Distribute Fees (${selectedBasket.symbol})`,
      );
      onNotify(`Distributed accrued fee shares for ${selectedBasket.symbol}.`);
      await loadState();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Fee distribution failed.");
    } finally {
      setBusyPhase("");
      submittingRef.current = false;
    }
  }

  async function handleRefundExpiredZap(zapAddress: string) {
    if (submittingRef.current || !address) return;
    submittingRef.current = true;
    setError("");
    setBusyPhase("Withdrawing expired SOL Zap escrow…");
    try {
      const connection = makeRpcConnection();
      const buyerPk = new PublicKey(address);
      const ix = buildWithdrawExpiredZapIx({
        buyer: buyerPk,
        zapOrderPda: new PublicKey(zapAddress),
      });
      const built = await finalizeUnsignedTx(connection, buyerPk, [ix]);
      await signAndSendLegacy(
        connection,
        built.transaction,
        built.lastValidBlockHeight,
        "Withdraw Expired Zap",
      );
      onNotify("Refunded 100% of SOL from expired Zap escrow.");
      await loadState();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Zap withdrawal failed.");
    } finally {
      setBusyPhase("");
      submittingRef.current = false;
    }
  }

  function copyBlinkLink() {
    if (!selectedBasket) return;
    const actionUrl = `${window.location.origin}/api/actions/basket/${selectedBasket.id}`;
    const blinkUrl = `https://dial.to/?action=solana-action:${encodeURIComponent(actionUrl)}&cluster=devnet`;
    void navigator.clipboard.writeText(blinkUrl);
    setCopiedBlink(true);
    onNotify(`Copied Solana Blink URL for ${selectedBasket.symbol}.`);
    setTimeout(() => setCopiedBlink(false), 2500);
  }

  function copyPermalink() {
    if (!selectedBasket) return;
    const link = buildVaultSharePermalink(window.location.origin, selectedBasket.symbol);
    void navigator.clipboard.writeText(link);
    setCopiedShareLink(true);
    onNotify(`Copied direct share link for ${selectedBasket.name} ($${selectedBasket.symbol}).`);
    setTimeout(() => setCopiedShareLink(false), 2500);
  }

  function postVaultOnX() {
    if (!selectedBasket) return;
    const permalink = buildVaultSharePermalink(window.location.origin, selectedBasket.symbol);
    window.open(
      buildVaultXShareUrl({
        name: selectedBasket.name,
        symbol: selectedBasket.symbol,
        constituentCount: selectedBasket.constituents.length,
        permalink,
      }),
      "_blank",
      "noopener,noreferrer",
    );
  }

  const userSolUi = state ? Number(BigInt(state.userSolLamports || "0")) / 1e9 : 0;
  const liveSolUsd = state?.solPriceUsd && state.solPriceUsd > 1 ? state.solPriceUsd : 155;

  return (
    <div className="lab-workspace">
      <div className="lab-header-row">
        <div>
          <h1 className="lab-h1">Solana Devnet Vault Desk (v2)</h1>
          <p className="lab-subtitle">
            Zero-oracle in-kind vaults (`ajey_vault_v2`), daily recipe multiplier `k`
            rebase, CoinGecko 2% pool-depth caps, decaying-quote SOL Zap, and Solana Blinks.
          </p>
        </div>
        <div className="lab-header-actions">
          <button
            type="button"
            className="lab-btn-ghost"
            onClick={() => void loadState()}
            disabled={loading}
          >
            <RefreshCw size={14} className={loading ? "spin" : ""} /> Refresh Chain
          </button>
          {onOpenLegacyLending && (
            <button
              type="button"
              className="lab-btn-ghost"
              onClick={onOpenLegacyLending}
            >
              Legacy v1 Prototype
            </button>
          )}
        </div>
      </div>

      <ApiXrayInspector
        active={xray}
        traces={state?._xray ?? []}
        label="Solana Devnet Vault Desk"
      />

      {draft.items.length >= MIN_BASKET_CONSTITUENTS && state?.deployed && (
        <div className="staged-recipe-banner">
          <div>
            <strong>
              Staged Custom Index: {draft.name} ({draft.ticker})
            </strong>
            <span>
              {" "}
              · {draft.items.length} staged coins · Mint {(draft.mintFeeBps / 100).toFixed(2)}% (60% creator / 40% protocol) · Stream {(draft.streamingFeeBps / 100).toFixed(2)}%/yr
            </span>
          </div>
          <button
            type="button"
            className="lab-btn-primary"
            disabled={Boolean(busyPhase)}
            onClick={() => void handleDeployDraftVault()}
          >
            <Sparkles size={14} /> Deploy Custom Vault on Devnet
          </button>
        </div>
      )}

      {!loading && state && !state.deployed && (
        <div className="staged-recipe-banner">
          <HostBubble
            line={{
              who: "porky",
              text: `ajey_vault_v2 (${state.programId.slice(0, 8)}…) is compiled (459 KB SBF) & verified (20-token CULT20 atomic mint = 1,223/1,232B). Fund Devnet deployer ${state.deployerAddress ?? ""} at faucet.solana.com and run npm run deploy:devnet:v2 to flip live signing on — live CoinGecko CULT20 telemetry is active below.`,
            }}
          />
        </div>
      )}

      {error && (
        <div className="lab-alert-error" role="alert">
          {error}
        </div>
      )}
      {busyPhase && (
        <div className="lab-alert-info" role="status">
          {busyPhase}
        </div>
      )}

      {state && state.baskets.length > 0 && (
        <>
          <div className="meta-bento-grid">
            {state.baskets.map((b) => {
              const active = selectedBasket?.address === b.address;
              const mintedNum = Number(BigInt(b.effectiveShareSupply)) / Number(SHARE_SCALE);
              const capNum = Number(BigInt(b.supplyCap)) / Number(SHARE_SCALE);
              const utilPct = capNum > 0 ? Math.min(100, (mintedNum / capNum) * 100) : 0;

              return (
                <article
                  key={b.address}
                  className={active ? "meta-card active" : "meta-card"}
                  onClick={() => setSelectedAddress(b.address)}
                >
                  <div className="meta-card-top">
                    <div>
                      <h2 className="meta-card-title">
                        {b.name} <span className="meta-symbol-pill">${b.symbol}</span>
                      </h2>
                      <span className="meta-sub">{b.tagline ?? b.tierLabel}</span>
                    </div>
                    <span className="heat-pill tabular-nums">
                      ${b.navPerShareUsd.toFixed(4)} NAV
                    </span>
                  </div>

                  <div className="meta-metrics tabular-nums">
                    <div>
                      <span>24h Return</span>
                      <strong
                        className={
                          (b.return24hPct ?? 0) > 0
                            ? "lab-pos"
                            : (b.return24hPct ?? 0) < 0
                              ? "lab-neg"
                              : ""
                        }
                      >
                        {(b.return24hPct ?? 0) > 0 ? "+" : ""}
                        {(b.return24hPct ?? 0).toFixed(2)}%
                      </strong>
                    </div>
                    <div>
                      <span>Constituents</span>
                      <strong>
                        {b.constituents.length} ({b.txAccountCount}/64 accts)
                      </strong>
                    </div>
                    <div>
                      <span>Creator Earned</span>
                      <strong className="lab-pos">
                        {b.tier === 1
                          ? `$${(b.creatorTotalEarnedUsd ?? 0).toFixed(2)}`
                          : `${utilPct.toFixed(1)}% cap`}
                      </strong>
                    </div>
                  </div>

                  <div className="meta-card-foot tabular-nums">
                    <span>
                      Your Shares: <strong>{formatShares(b.userShareBalance)}</strong>
                    </span>
                    <span className="meta-link-inline">
                      Select Vault <ArrowRight size={13} />
                    </span>
                  </div>
                </article>
              );
            })}
          </div>

          {selectedBasket && (
            <div className="compose-grid">
              {/* Left: 3-Door Execution Ticket */}
              <section className="lab-card">
                <div className="lab-card-head">
                  <div>
                    <h2 className="lab-h2">
                      Trade {selectedBasket.name} ({selectedBasket.symbol})
                    </h2>
                    <p className="lab-muted">
                      {selectedBasket.tagline ? `${selectedBasket.tagline} · ` : ""}
                      Backed 100% in-kind inside PDA{" "}
                      <a
                        href={`https://explorer.solana.com/address/${selectedBasket.address}?cluster=devnet`}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-explorer-link"
                      >
                        {selectedBasket.address.slice(0, 6)}…{selectedBasket.address.slice(-4)}{" "}
                        <ExternalLink size={12} />
                      </a>
                    </p>
                  </div>
                  <div className="lab-header-actions">
                    <button
                      type="button"
                      className="lab-btn-ghost"
                      onClick={copyPermalink}
                    >
                      {copiedShareLink ? <Check size={14} /> : <Copy size={14} />}
                      {copiedShareLink ? "Link Copied" : "Share Link"}
                    </button>
                    <button
                      type="button"
                      className="lab-btn-ghost"
                      onClick={postVaultOnX}
                    >
                      <Share2 size={14} /> Post on X
                    </button>
                    <button
                      type="button"
                      className="lab-btn-ghost"
                      onClick={copyBlinkLink}
                    >
                      {copiedBlink ? <Check size={14} /> : <Sparkles size={14} />}
                      {copiedBlink ? "Blink Copied" : "Solana Blink"}
                    </button>
                  </div>
                </div>

                <div className="lane-tabs" role="tablist" aria-label="Vault execution doors">
                  <button
                    type="button"
                    role="tab"
                    aria-selected={door === "zap"}
                    className={door === "zap" ? "active" : ""}
                    onClick={() => setDoor("zap")}
                  >
                    <Zap size={14} /> 1. Zap SOL (Escrow)
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={door === "mint"}
                    className={door === "mint" ? "active" : ""}
                    onClick={() => setDoor("mint")}
                  >
                    <Layers size={14} /> 2. In-Kind Atomic Mint
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={door === "redeem"}
                    className={door === "redeem" ? "active" : ""}
                    onClick={() => setDoor("redeem")}
                  >
                    <Flame size={14} /> 3. Burn &amp; Claim
                  </button>
                </div>

                {door === "zap" && (
                  <div className="vault-ticket-body">
                    <p className="lab-muted">
                      Escrows Devnet SOL with a 5-minute linearly decaying share floor.
                      Our keeper fills immediately from share inventory (`0.20%` protocol +
                      `0.30%` host SOL fee); unfilled orders refund 100% after expiry.
                    </p>
                    <div className="lab-field-row">
                      <label htmlFor="zap-sol-input">Devnet SOL Amount</label>
                      <span className="lab-muted tabular-nums">
                        Wallet: {userSolUi.toFixed(3)} SOL
                      </span>
                    </div>
                    <div className="preset-row">
                      <input
                        id="zap-sol-input"
                        type="number"
                        step="0.05"
                        min="0.01"
                        max="25"
                        value={zapSol}
                        onChange={(e) => setZapSol(e.target.value)}
                        className="lab-input tabular-nums"
                      />
                      {["0.1", "0.25", "0.5", "1.0"].map((preset) => (
                        <button
                          key={preset}
                          type="button"
                          className={zapSol === preset ? "chip active" : "chip"}
                          onClick={() => setZapSol(preset)}
                        >
                          {preset} SOL
                        </button>
                      ))}
                    </div>
                    <div className="meter-strip tabular-nums">
                      <div>
                        <span>Quoted Output (SOL ${liveSolUsd.toFixed(2)})</span>
                        <strong>
                          ~
                          {(
                            ((Number(zapSol) || 0) * liveSolUsd * 0.995) /
                            Math.max(selectedBasket.navPerShareUsd, 0.01)
                          ).toFixed(2)}{" "}
                          {selectedBasket.symbol}
                        </strong>
                      </div>
                      <div>
                        <span>All-In Fees</span>
                        <strong>
                          0.50% SOL + {(selectedBasket.mintFeeBps / 100).toFixed(2)}% (60% Creator)
                        </strong>
                      </div>
                    </div>
                    <button
                      type="button"
                      className="lab-btn-primary full-width"
                      disabled={Boolean(busyPhase) || !state.deployed}
                      onClick={() => void handleZapSol()}
                    >
                      <Zap size={15} /> {address ? `Zap ${zapSol} SOL into ${selectedBasket.symbol}` : "Connect Wallet to Zap"}
                    </button>
                  </div>
                )}

                {door === "mint" && (
                  <div className="vault-ticket-body">
                    <p className="lab-muted">
                      Delivers exact `b_i * k` constituent units across all{" "}
                      {selectedBasket.constituents.length} tokens in{" "}
                      {selectedBasket.altAddress
                        ? "1 v0 Address-Lookup-Table transaction (<1,232B)"
                        : "1 atomic Solana transaction"}
                      . Zero price oracle inside the vault.
                    </p>
                    <div className="lab-field-row">
                      <label htmlFor="mint-share-input">Gross Shares to Mint (min 1.0)</label>
                      <span className="lab-muted tabular-nums">
                        Mint Fee: {(selectedBasket.mintFeeBps / 100).toFixed(2)}%
                      </span>
                    </div>
                    <div className="preset-row">
                      <input
                        id="mint-share-input"
                        type="number"
                        step="1"
                        min="1"
                        max="5000"
                        value={shareInput}
                        onChange={(e) => setShareInput(e.target.value)}
                        className="lab-input tabular-nums"
                      />
                      {["5", "10", "25", "100"].map((p) => (
                        <button
                          key={p}
                          type="button"
                          className={shareInput === p ? "chip active" : "chip"}
                          onClick={() => setShareInput(p)}
                        >
                          {p} Shares
                        </button>
                      ))}
                    </div>
                    <div className="dual-btn-row">
                      <button
                        type="button"
                        className="lab-btn-ghost"
                        disabled={Boolean(busyPhase) || !state.deployed}
                        onClick={() => void handleJudgeFaucet()}
                      >
                        <Sparkles size={14} /> 1. Claim Judge Faucet Tokens
                      </button>
                      <button
                        type="button"
                        className="lab-btn-primary"
                        disabled={Boolean(busyPhase) || !state.deployed}
                        onClick={() => void handleAtomicMint()}
                      >
                        <Layers size={14} /> 2. Atomic Mint {shareInput} {selectedBasket.symbol}
                      </button>
                    </div>
                  </div>
                )}

                {door === "redeem" && (
                  <div className="vault-ticket-body">
                    <p className="lab-muted">
                      Unconditional 2-step exit (`burn_for_claim` -&gt;{" "}
                      `claim_constituents`). Cannot be paused by guardian, risk keeper, or
                      expired supply caps. Each constituent pays out independently and closes
                      the claim PDA to refund rent.
                    </p>
                    <div className="lab-field-row">
                      <label htmlFor="burn-share-input">Shares to Burn (min 1.0)</label>
                      <span className="lab-muted tabular-nums">
                        Available: {formatShares(selectedBasket.userShareBalance)}{" "}
                        {selectedBasket.symbol}
                      </span>
                    </div>
                    <input
                      id="burn-share-input"
                      type="number"
                      step="1"
                      min="1"
                      value={shareInput}
                      onChange={(e) => setShareInput(e.target.value)}
                      className="lab-input tabular-nums"
                    />
                    <button
                      type="button"
                      className="lab-btn-primary full-width"
                      disabled={Boolean(busyPhase) || !state.deployed}
                      onClick={() => void handleBurnAndClaim()}
                    >
                      <Flame size={15} /> Burn {shareInput} {selectedBasket.symbol} &amp; Claim All Constituents
                    </button>
                  </div>
                )}

                {state.userZaps.length > 0 && (
                  <div className="open-orders-box tabular-nums">
                    <h3 className="lab-h3">Your Open Zap Escrows</h3>
                    {state.userZaps.map((z) => {
                      const expired = nowMs / 1000 > z.expiresAt;
                      return (
                        <div key={z.address} className="open-order-row">
                          <span>
                            {(Number(z.lamportsEscrowed) / 1e9).toFixed(3)} SOL ·{" "}
                            {expired ? "Expired" : "Active"}
                          </span>
                          {expired && (
                            <button
                              type="button"
                              className="lab-btn-ghost"
                              onClick={() => void handleRefundExpiredZap(z.address)}
                            >
                              Refund 100% SOL
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>

              {/* Right: Vault Telemetry, Risk Keeper Heartbeat & Constituent Proof */}
              <section className="lab-card">
                <div className="lab-card-head">
                  <h2 className="lab-h2">On-Chain Vault Telemetry &amp; Risk Gate</h2>
                  <span className="verdict-badge verdict-admit tabular-nums">
                    <ShieldCheck size={13} /> {selectedBasket.txAccountCount}/64 Accts
                  </span>
                </div>

                <div className="safety-meters-grid tabular-nums">
                  <div className="safety-meter-box">
                    <span>Supply vs Depth Cap</span>
                    <strong>
                      {formatShares(selectedBasket.effectiveShareSupply)} /{" "}
                      {formatShares(selectedBasket.supplyCap)}
                    </strong>
                    <small>
                      CoinGecko 2% Depth Cap: {formatCompactUsd(selectedBasket.coingeckoDepthCapUsd)}
                    </small>
                  </div>
                  <div className="safety-meter-box">
                    <span>24h Cap Heartbeat</span>
                    <strong>{formatExpiryCountdown(selectedBasket.capExpiresAt, nowMs)}</strong>
                    <small>Mints fail closed if keeper misses 24h window</small>
                  </div>
                  <div className="safety-meter-box">
                    <span>
                      {selectedBasket.tier === 1
                        ? "Creator 60% Fee Share"
                        : "Protocol Fee Shares"}
                    </span>
                    <strong className="lab-pos">
                      {selectedBasket.tier === 1
                        ? `$${(selectedBasket.creatorTotalEarnedUsd ?? 0).toFixed(2)} earned`
                        : `${formatShares(selectedBasket.pendingFeeShares)} pending`}
                    </strong>
                    <small>
                      {selectedBasket.tier === 1
                        ? `${formatShares(selectedBasket.harvestedCreatorFeeShares ?? "0")} harvested · ${formatShares(selectedBasket.pendingFeeShares)} claimable`
                        : "100% Protocol Cold Treasury"}
                    </small>
                  </div>
                </div>

                <div className="dual-btn-row" style={{ marginTop: "0.85rem" }}>
                  <button
                    type="button"
                    className="lab-btn-ghost"
                    disabled={Boolean(busyPhase)}
                    onClick={() => void handleRefreshDepthCap()}
                  >
                    <RefreshCw size={14} /> Run CoinGecko Cap Heartbeat
                  </button>
                  <button
                    type="button"
                    className="lab-btn-ghost"
                    disabled={Boolean(busyPhase)}
                    onClick={() => void handleDistributeFees()}
                  >
                    <Copy size={14} /> Distribute Accrued Fees
                  </button>
                </div>

                <div className="constituent-scroll-wrap" style={{ marginTop: "1rem" }}>
                  <table className="lab-table tabular-nums">
                    <thead>
                      <tr>
                        <th>Token</th>
                        <th>Standard</th>
                        <th>Recipe Units / Share</th>
                        <th>CG Price</th>
                        <th>Slice ($)</th>
                      </tr>
                    </thead>
                    <tbody>
                      {selectedBasket.constituents.map((c) => {
                        const effUnits =
                          (Number(c.baseUnits) / 10 ** c.decimals) *
                          selectedBasket.kMultiplier;
                        return (
                          <tr key={c.mint}>
                            <td>
                              <strong>{c.symbol}</strong>
                            </td>
                            <td>
                              <span className={c.isToken2022 ? "std-pill t22" : "std-pill spl"}>
                                {c.isToken2022 ? "Token-2022" : "SPL"}
                              </span>
                            </td>
                            <td>{effUnits.toLocaleString("en-US", { maximumFractionDigits: 4 })}</td>
                            <td>${c.priceUsd < 0.01 ? c.priceUsd.toFixed(6) : c.priceUsd.toFixed(3)}</td>
                            <td>${c.sliceUsd.toFixed(4)}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {txLog.length > 0 && (
                  <div className="tx-journal-box tabular-nums">
                    <h3 className="lab-h3">Verified Devnet Transactions</h3>
                    {txLog.map((t) => (
                      <div key={t.signature} className="tx-journal-row">
                        <span>{t.label}</span>
                        <a
                          href={`https://explorer.solana.com/tx/${t.signature}?cluster=devnet`}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-explorer-link"
                        >
                          {t.signature.slice(0, 8)}…{t.signature.slice(-6)}{" "}
                          <ExternalLink size={12} />
                        </a>
                      </div>
                    ))}
                  </div>
                )}

                <CoinGeckoAttribution mode="both" />
              </section>
            </div>
          )}
        </>
      )}
    </div>
  );
}
