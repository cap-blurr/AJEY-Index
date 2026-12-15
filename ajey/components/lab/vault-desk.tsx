"use client";

import Link from "next/link";
import { Buffer } from "buffer";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  ExternalLink,
  Flame,
  Layers,
  Lock,
  RefreshCw,
  Search,
  Share2,
  Sparkles,
  Wrench,
  X,
  Zap,
} from "lucide-react";
import {
  AddressLookupTableAccount,
  ComputeBudgetProgram,
  PublicKey,
  Transaction,
} from "@solana/web3.js";
import { HostBubble } from "@/components/app/hosts";
import { Chrome, Neon } from "@/components/landing/ui";
import {
  ApiXrayInspector,
  CoinGeckoAttribution,
  type XrayTraceItem,
} from "./attribution";
import {
  cleanDraftSymbol,
  computeDraftTelemetry,
  computeMaxBurnableSharesUi,
  findBasketByFocusQuery,
  formatCompactUsd,
  MIN_BASKET_CONSTITUENTS,
  shouldShowStagedDraftBanner,
  type BasketDraft,
} from "./basket-state";
import { parseUnits } from "@/lib/solana/amounts";
import {
  makeBrowserRpcConnection,
  recordWalletActivity,
  signSendAndConfirmHttp,
  type SignableTx,
} from "@/lib/solana/tx-executor";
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

type Props = {
  address: string;
  xray: boolean;
  draft: BasketDraft;
  focusVaultQuery?: string;
  onSelectVaultRoute?: (vaultId: string) => void;
  onBrowseAllVaults?: () => void;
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
  initializedVaultAtas?: number;
  vaultReady?: boolean;
  userShareBalance: string;
  constituents: EnrichedConstituent[];
};

type ApiV2State = {
  deployed: boolean;
  network: "devnet";
  programId: string;
  solPriceUsd?: number;
  sharedMintAltAddress?: string | null;
  keeperAltAddress?: string | null;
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

function nowMsSafe(): number {
  return Date.now();
}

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
  if (diffSec <= 0) return "Expired (refreshing)";
  const hrs = Math.floor(diffSec / 3600);
  const mins = Math.floor((diffSec % 3600) / 60);
  return `${hrs}h ${mins}m left`;
}

export default function VaultDesk({
  address,
  xray,
  draft,
  focusVaultQuery,
  onSelectVaultRoute,
  onBrowseAllVaults,
  onConnectWallet,
  signTransaction,
  onNotify,
}: Props) {
  const [state, setState] = useState<ApiV2State | null>(null);
  const [selectedAddress, setSelectedAddress] = useState<string>("");
  const [vaultFilter, setVaultFilter] = useState("");
  const [door, setDoor] = useState<"zap" | "redeem">("zap");
  const [showProDrawer, setShowProDrawer] = useState(false);
  const [zapSol, setZapSol] = useState("0.1");
  const [mintSharesInput, setMintSharesInput] = useState("5");
  const [burnSharesInput, setBurnSharesInput] = useState("2");
  const [draftDismissed, setDraftDismissed] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busyPhase, setBusyPhase] = useState("");
  const [error, setError] = useState("");
  const [copiedShareLink, setCopiedShareLink] = useState(false);
  const [liveTickPrices, setLiveTickPrices] = useState<Record<string, number>>({});
  const [streamMode, setStreamMode] = useState<"ws" | "sdk" | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [txLog, setTxLog] = useState<TxJournalItem[]>([]);
  const submittingRef = useRef(false);
  const loadSeqRef = useRef(0);
  const abortRef = useRef<AbortController | null>(null);
  const appliedFocusRef = useRef<string>("");
  const pendingDraftIdRef = useRef<{ sig: string; basketId: bigint } | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);

  // Isolate local transaction journal and transient errors across wallet switches
  useEffect(() => {
    pendingDraftIdRef.current = null;
    const t = setTimeout(() => {
      setTxLog([]);
      setError("");
      setDraftDismissed(false);
    }, 0);
    return () => clearTimeout(t);
  }, [address]);

  const loadState = useCallback(async () => {
    const seq = ++loadSeqRef.current;
    setLoading(true);
    try {
      const qs = address ? `?owner=${encodeURIComponent(address)}` : "";
      const res = await fetch(`/api/v2/baskets${qs}`, { cache: "no-store" });
      const json = (await res.json()) as ApiV2State & { error?: string };
      if (!res.ok) throw new Error(json.error || "Unable to fetch v2 vault state.");
      if (seq !== loadSeqRef.current) return;
      setState(json);
      setSelectedAddress((prev) => {
        const cleanFocus = (focusVaultQuery ?? "").trim();
        if (cleanFocus && appliedFocusRef.current !== cleanFocus) {
          const matched = findBasketByFocusQuery(json.baskets, cleanFocus);
          if (matched) {
            appliedFocusRef.current = cleanFocus;
            return matched.address;
          }
        }
        if (prev && json.baskets.some((b) => b.address === prev)) return prev;
        const firstReady = json.baskets.find((b) => b.vaultReady !== false);
        return firstReady?.address ?? json.baskets[0]?.address ?? "";
      });
      setError("");
    } catch (e) {
      if (seq !== loadSeqRef.current) return;
      setError(e instanceof Error ? e.message : "Failed to load devnet vaults.");
    } finally {
      if (seq === loadSeqRef.current) {
        setLoading(false);
      }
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

  const readyBaskets = useMemo(
    () => (state?.baskets ?? []).filter((b) => b.vaultReady !== false),
    [state],
  );

  const myIncompleteBaskets = useMemo(
    () =>
      (state?.baskets ?? []).filter(
        (b) => b.vaultReady === false && Boolean(address) && b.creator === address,
      ),
    [state, address],
  );

  const filteredReadyBaskets = useMemo(() => {
    const q = vaultFilter.trim().toLowerCase();
    if (!q) return readyBaskets;
    return readyBaskets.filter(
      (b) =>
        b.name.toLowerCase().includes(q) ||
        b.symbol.toLowerCase().includes(q) ||
        b.metaTag.toLowerCase().includes(q),
    );
  }, [readyBaskets, vaultFilter]);

  const selectedBasket = useMemo(
    () =>
      state?.baskets.find((b) => b.address === selectedAddress) ??
      readyBaskets[0] ??
      state?.baskets[0] ??
      null,
    [state, selectedAddress, readyBaskets],
  );

  // Live CoinGecko WebSocket (G1) ticker via /api/cg/stream on Direct Zap view
  const streamMintsKey = useMemo(() => {
    if (!focusVaultQuery?.trim() || !selectedBasket) return "";
    return selectedBasket.constituents
      .map((c) => c.mainnetMint)
      .filter((m): m is string => Boolean(m))
      .slice(0, 20)
      .join(",");
  }, [focusVaultQuery, selectedBasket]);

  useEffect(() => {
    if (!streamMintsKey || typeof window === "undefined" || typeof EventSource === "undefined") {
      return;
    }
    const es = new EventSource(`/api/cg/stream?mints=${encodeURIComponent(streamMintsKey)}`);
    const onStatus = (e: MessageEvent) => {
      try {
        const parsed = JSON.parse(String(e.data)) as { mode?: "ws" | "sdk" };
        if (parsed.mode) setStreamMode(parsed.mode);
      } catch {
        // ignore
      }
    };
    const onTick = (e: MessageEvent) => {
      try {
        const parsed = JSON.parse(String(e.data)) as {
          mint?: string;
          priceUsd?: number;
          source?: "ws" | "sdk";
        };
        if (parsed.source) setStreamMode(parsed.source);
        if (parsed.mint && typeof parsed.priceUsd === "number" && parsed.priceUsd > 0) {
          setLiveTickPrices((prev) => ({ ...prev, [parsed.mint!]: parsed.priceUsd! }));
        }
      } catch {
        // ignore
      }
    };
    es.addEventListener("status", onStatus as EventListener);
    es.addEventListener("tick", onTick as EventListener);
    return () => {
      es.removeEventListener("status", onStatus as EventListener);
      es.removeEventListener("tick", onTick as EventListener);
      es.close();
    };
  }, [streamMintsKey]);

  const liveNavPerShareUsd = useMemo(() => {
    if (!selectedBasket) return 0;
    let total = 0;
    let usedTick = false;
    for (const c of selectedBasket.constituents) {
      const ticked = c.mainnetMint ? liveTickPrices[c.mainnetMint] : undefined;
      if (ticked && ticked > 0) {
        usedTick = true;
        const effUnits =
          (Number(c.baseUnits) / 10 ** c.decimals) * selectedBasket.kMultiplier;
        total += effUnits * ticked;
      } else {
        total += c.sliceUsd;
      }
    }
    return usedTick && total > 0 ? total : selectedBasket.navPerShareUsd;
  }, [selectedBasket, liveTickPrices]);

  function selectVault(b: ApiBasket) {
    setSelectedAddress(b.address);
    appliedFocusRef.current = b.id;
    onSelectVaultRoute?.(b.id);
    if (typeof window !== "undefined" && window.innerWidth < 1024) {
      stageRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }

  function recordSig(signature: string, label: string) {
    setTxLog((prev) => [{ signature, label, timestamp: Date.now() }, ...prev].slice(0, 8));
  }

  function cancelActiveTx() {
    abortRef.current?.abort();
    abortRef.current = null;
    submittingRef.current = false;
    setBusyPhase("");
    setError("Operation cancelled.");
  }

  function beginTx(): AbortController {
    abortRef.current?.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    return ctrl;
  }

  async function handleFinalizeVault(basketPda: string, symbol: string) {
    if (submittingRef.current) return;
    submittingRef.current = true;
    setError("");
    setBusyPhase(`Initializing vault token accounts for $${symbol} on Devnet…`);
    try {
      const res = await fetch("/api/devnet/v2-finalize-vault", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ basketPda }),
      });
      const json = (await res.json()) as {
        ok?: boolean;
        initializedCreated?: number;
        signatures?: string[];
        error?: string;
      };
      if (!res.ok || !json.ok) {
        throw new Error(json.error || "Unable to initialize vault token accounts.");
      }
      if (json.signatures?.[0]) {
        recordSig(json.signatures[0], `Finalize $${symbol} Vault ATAs`);
      }
      onNotify(`$${symbol} vault setup complete! Ready for SOL Zaps & trading.`);
      await loadState();
    } catch (e) {
      setError(formatSolanaTxError(e));
    } finally {
      setBusyPhase("");
      submittingRef.current = false;
    }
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
    const ctrl = beginTx();
    setError("");
    setBusyPhase("Opening decaying-quote SOL Zap escrow on Devnet…");
    try {
      const connection = makeBrowserRpcConnection();
      const buyer = new PublicKey(address);
      const lamportsIn = BigInt(Math.round(solVal * 1_000_000_000));
      const liveSolUsd = state.solPriceUsd && state.solPriceUsd > 1 ? state.solPriceUsd : 155;
      const netUsd = solVal * liveSolUsd * 0.995;
      const nav = Math.max(selectedBasket.navPerShareUsd, 0.01);
      if (netUsd < nav) {
        const minSol = Math.ceil((nav / (liveSolUsd * 0.995)) * 1000) / 1000;
        throw new Error(
          `Minimum SOL Zap for 1.0 ${selectedBasket.symbol} share is ${minSol.toFixed(3)} SOL.`,
        );
      }
      const startShares = BigInt(Math.round((netUsd / nav) * Number(SHARE_SCALE)));
      const minShares = (startShares * 9_800n) / 10_000n;
      const orderId = BigInt(nowMsSafe());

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
      const openSig = await signSendAndConfirmHttp({
        connection,
        tx: built.transaction,
        lastValidBlockHeight: built.lastValidBlockHeight,
        signTransaction,
        walletAddress: address,
        label: `Open Zap (${solVal} SOL -> ${selectedBasket.symbol})`,
        basketAddress: selectedBasket.address,
        signal: ctrl.signal,
        onStatus: (s) => setBusyPhase(`SOL Zap: ${s}`),
      });
      recordSig(openSig, `Open Zap (${solVal} SOL -> ${selectedBasket.symbol})`);

      setBusyPhase("Keeper JIT-minting & filling your Zap order on Devnet…");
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
          `Keeper Fill Zap (+${formatShares(fillJson.sharesDelivered ?? "0")} ${selectedBasket.symbol})`,
        );
        recordWalletActivity(address, {
          signature: fillJson.signature,
          label: `Zap Filled (+${formatShares(fillJson.sharesDelivered ?? "0")} ${selectedBasket.symbol})`,
          status: "confirmed",
          timestamp: nowMsSafe(),
          wallet: address,
          basketAddress: selectedBasket.address,
        });
        onNotify(
          `Zap filled on Solana Devnet: +${formatShares(fillJson.sharesDelivered ?? "0")} ${selectedBasket.symbol} shares.`,
        );
      } else {
        onNotify(
          fillJson.error
            ? `Zap escrowed on Devnet; keeper notice: ${fillJson.error}`
            : "Zap order escrowed on Devnet. Unfilled orders refund 100% after 5m.",
        );
      }
      await loadState();
    } catch (e) {
      setError(formatSolanaTxError(e));
    } finally {
      abortRef.current = null;
      setBusyPhase("");
      submittingRef.current = false;
    }
  }

  async function handleJudgeFaucet() {
    if (submittingRef.current) return;
    if (!address) return onConnectWallet();
    if (!selectedBasket) return;

    submittingRef.current = true;
    const ctrl = beginTx();
    setError("");
    setBusyPhase(`Funding all ${selectedBasket.constituents.length} Devnet test tokens…`);
    try {
      const res = await fetch("/api/devnet/v2-faucet", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          address,
          basketPda: selectedBasket.address,
          sharesTarget: Math.max(25, Number(mintSharesInput) || 25),
        }),
      });
      const json = (await res.json()) as {
        ok?: boolean;
        fundedOnServer?: boolean;
        signatures?: string[];
        transactions?: string[];
        lastValidBlockHeight?: number;
        constituentsFunded?: number;
        error?: string;
      };
      if (!res.ok) {
        throw new Error(json.error || "Faucet unavailable.");
      }

      if (json.fundedOnServer) {
        const firstSig = json.signatures?.[0];
        if (firstSig) {
          recordSig(firstSig, `1-Click Devnet Faucet (${selectedBasket.symbol})`);
          recordWalletActivity(address, {
            signature: firstSig,
            label: `Devnet Faucet (${json.constituentsFunded ?? selectedBasket.constituents.length} ${selectedBasket.symbol} tokens)`,
            status: "confirmed",
            timestamp: nowMsSafe(),
            wallet: address,
            basketAddress: selectedBasket.address,
          });
        }
        onNotify(
          `Funded all ${json.constituentsFunded ?? selectedBasket.constituents.length} ${selectedBasket.symbol} test constituents on Devnet!`,
        );
        await loadState();
        return;
      }

      const txs = json.transactions;
      if (!txs?.length) {
        throw new Error(json.error || "Faucet unavailable.");
      }
      const connection = makeBrowserRpcConnection();
      for (let i = 0; i < txs.length; i++) {
        const tx = Transaction.from(Buffer.from(txs[i], "base64"));
        const sig = await signSendAndConfirmHttp({
          connection,
          tx,
          lastValidBlockHeight: json.lastValidBlockHeight!,
          signTransaction,
          walletAddress: address,
          label: `Devnet Faucet (${i + 1}/${txs.length})`,
          basketAddress: selectedBasket.address,
          signal: ctrl.signal,
          onStatus: (s) =>
            setBusyPhase(`Faucet batch ${i + 1}/${txs.length}: ${s}`),
        });
        recordSig(sig, `Devnet Faucet (${i + 1}/${txs.length})`);
      }
      onNotify(
        `Funded all ${json.constituentsFunded} ${selectedBasket.symbol} test constituents on Devnet.`,
      );
      await loadState();
    } catch (e) {
      setError(formatSolanaTxError(e));
    } finally {
      abortRef.current = null;
      setBusyPhase("");
      submittingRef.current = false;
    }
  }

  async function handleAtomicMint() {
    if (submittingRef.current) return;
    if (!address) return onConnectWallet();
    if (!selectedBasket) return;

    let grossShares: bigint;
    try {
      grossShares = parseUnits(mintSharesInput.trim(), 6);
    } catch {
      setError("Enter a valid share amount (up to 6 decimal places).");
      return;
    }
    const whole = Number(grossShares) / Number(SHARE_SCALE);
    if (grossShares < SHARE_SCALE || whole > 5_000) {
      setError("Minimum atomic mint is 1.0 whole share (max 5,000 shares per tx).");
      return;
    }

    submittingRef.current = true;
    const ctrl = beginTx();
    setError("");
    setBusyPhase(`Building ${selectedBasket.constituents.length}-constituent atomic mint…`);
    try {
      const connection = makeBrowserRpcConnection();
      const userPk = new PublicKey(address);
      const decoded = toDecodedBasket(selectedBasket);
      const { preIxs, ix } = buildMintBasketIx({
        user: userPk,
        basket: decoded,
        grossShares,
      });

      let sig = "";
      if (selectedBasket.constituents.length > 8) {
        const altAddrs = Array.from(
          new Set(
            [selectedBasket.altAddress, state?.keeperAltAddress, state?.sharedMintAltAddress].filter(
              (x): x is string => Boolean(x),
            ),
          ),
        );
        const altResults = await Promise.all(
          altAddrs.map((addr) => connection.getAddressLookupTable(new PublicKey(addr))),
        );
        const tables: AddressLookupTableAccount[] = altResults
          .map((r) => r.value)
          .filter((t): t is AddressLookupTableAccount => t !== null);
        const builtV0 = await finalizeVersionedTx(
          connection,
          userPk,
          [...preIxs, ix],
          tables,
        );
        let serializedLen = 9999;
        try {
          serializedLen = builtV0.transaction.serialize().length;
        } catch {
          serializedLen = 9999;
        }
        if (serializedLen > 1232) {
          throw new Error(
            `This ${selectedBasket.constituents.length}-coin vault is not indexed in a Lookup Table yet. Use Door 1 (Zap SOL) to mint via the Keeper ALT.`,
          );
        }
        sig = await signSendAndConfirmHttp({
          connection,
          tx: builtV0.transaction,
          lastValidBlockHeight: builtV0.lastValidBlockHeight,
          signTransaction,
          walletAddress: address,
          label: `Atomic Mint ${whole} ${selectedBasket.symbol}`,
          basketAddress: selectedBasket.address,
          signal: ctrl.signal,
          onStatus: (s) => setBusyPhase(`Atomic Mint: ${s}`),
        });
      } else {
        const built = await finalizeUnsignedTx(connection, userPk, [...preIxs, ix]);
        sig = await signSendAndConfirmHttp({
          connection,
          tx: built.transaction,
          lastValidBlockHeight: built.lastValidBlockHeight,
          signTransaction,
          walletAddress: address,
          label: `Atomic Mint ${whole} ${selectedBasket.symbol}`,
          basketAddress: selectedBasket.address,
          signal: ctrl.signal,
          onStatus: (s) => setBusyPhase(`Atomic Mint: ${s}`),
        });
      }
      recordSig(sig, `Atomic Mint ${whole} ${selectedBasket.symbol}`);
      onNotify(
        `Minted ${whole} ${selectedBasket.symbol} shares atomically across ${selectedBasket.constituents.length} constituents.`,
      );
      await loadState();
    } catch (e) {
      setError(formatSolanaTxError(e));
    } finally {
      abortRef.current = null;
      setBusyPhase("");
      submittingRef.current = false;
    }
  }

  async function handleBurnAndClaim() {
    if (submittingRef.current) return;
    if (!address) return onConnectWallet();
    if (!selectedBasket) return;

    let burnShares: bigint;
    try {
      burnShares = parseUnits(burnSharesInput.trim(), 6);
    } catch {
      setError("Enter a valid share amount to burn (up to 6 decimal places).");
      return;
    }
    if (burnShares < SHARE_SCALE) {
      setError("Minimum burn size is 1.0 whole share.");
      return;
    }
    const whole = burnSharesInput.trim();
    const availRaw = BigInt(selectedBasket.userShareBalance || "0");
    if (availRaw < SHARE_SCALE) {
      setError(
        `You hold ${formatShares(availRaw)} ${selectedBasket.symbol} shares (minimum burn is 1.0 whole share).`,
      );
      return;
    }
    if (burnShares > availRaw) {
      const maxUi = computeMaxBurnableSharesUi(availRaw) ?? "1";
      setError(
        `You hold ${formatShares(availRaw)} ${selectedBasket.symbol} shares (net of mint fee). Click Max (${maxUi}) or enter up to ${maxUi} shares.`,
      );
      return;
    }

    submittingRef.current = true;
    const ctrl = beginTx();
    setError("");
    setBusyPhase("Step 1: Burning shares for unconditional RedemptionClaim…");
    try {
      const connection = makeBrowserRpcConnection();
      const redeemerPk = new PublicKey(address);
      const decoded = toDecodedBasket(selectedBasket);
      const claimNonce = BigInt(nowMsSafe());

      const burn = buildBurnForClaimIx({
        redeemer: redeemerPk,
        basket: decoded,
        burnShares,
        claimNonce,
      });

      const builtBurn = await finalizeUnsignedTx(connection, redeemerPk, [burn.ix]);
      const burnSig = await signSendAndConfirmHttp({
        connection,
        tx: builtBurn.transaction,
        lastValidBlockHeight: builtBurn.lastValidBlockHeight,
        signTransaction,
        walletAddress: address,
        label: `Burn ${whole} ${selectedBasket.symbol}`,
        basketAddress: selectedBasket.address,
        signal: ctrl.signal,
        onStatus: (s) => setBusyPhase(`Step 1 Burn: ${s}`),
      });
      recordSig(burnSig, `Burn ${whole} ${selectedBasket.symbol}`);

      const allIndices = decoded.constituents
        .map((c, idx) => (c.writtenOff ? -1 : idx))
        .filter((idx) => idx >= 0);
      const CHUNK = 6;
      for (let i = 0; i < allIndices.length; i += CHUNK) {
        const batchIdx = allIndices.slice(i, i + CHUNK);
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
        const label = `Claim Slices (${i + 1}–${Math.min(i + CHUNK, allIndices.length)})`;
        const claimSig = await signSendAndConfirmHttp({
          connection,
          tx: builtClaim.transaction,
          lastValidBlockHeight: builtClaim.lastValidBlockHeight,
          signTransaction,
          walletAddress: address,
          label,
          basketAddress: selectedBasket.address,
          signal: ctrl.signal,
          onStatus: (s) => setBusyPhase(`${label}: ${s}`),
        });
        recordSig(claimSig, label);
      }

      onNotify(
        `Burned ${whole} ${selectedBasket.symbol} and claimed all ${allIndices.length} constituent tokens + rent refund.`,
      );
      await loadState();
    } catch (e) {
      setError(formatSolanaTxError(e));
    } finally {
      abortRef.current = null;
      setBusyPhase("");
      submittingRef.current = false;
    }
  }

  async function handleClaimOpenClaim(claim: ApiV2State["userClaims"][number]) {
    if (submittingRef.current || !address || !state) return;
    const targetBasket = state.baskets.find((b) => b.address === claim.basket);
    if (!targetBasket) return;

    submittingRef.current = true;
    const ctrl = beginTx();
    setError("");
    setBusyPhase(`Claiming remaining ${targetBasket.symbol} constituent slices…`);
    try {
      const connection = makeBrowserRpcConnection();
      const redeemerPk = new PublicKey(address);
      const decoded = toDecodedBasket(targetBasket);
      const remainingIndices = decoded.constituents
        .map((c, idx) =>
          c.writtenOff || (claim.claimedBitmap & (1 << idx)) !== 0 ? -1 : idx,
        )
        .filter((idx) => idx >= 0);

      const CHUNK = 6;
      for (let i = 0; i < remainingIndices.length; i += CHUNK) {
        const batchIdx = remainingIndices.slice(i, i + CHUNK);
        const claimStep = buildClaimConstituentsIx({
          caller: redeemerPk,
          redeemer: redeemerPk,
          basket: decoded,
          claimPda: new PublicKey(claim.address),
          indices: batchIdx,
        });
        const builtClaim = await finalizeUnsignedTx(connection, redeemerPk, [
          ...claimStep.ataInitIxs,
          claimStep.ix,
        ]);
        const label = `Claim ${targetBasket.symbol} Slices (${i + 1}–${Math.min(i + CHUNK, remainingIndices.length)})`;
        const claimSig = await signSendAndConfirmHttp({
          connection,
          tx: builtClaim.transaction,
          lastValidBlockHeight: builtClaim.lastValidBlockHeight,
          signTransaction,
          walletAddress: address,
          label,
          basketAddress: targetBasket.address,
          signal: ctrl.signal,
          onStatus: (s) => setBusyPhase(`${label}: ${s}`),
        });
        recordSig(claimSig, label);
      }
      onNotify(`Claimed all remaining ${targetBasket.symbol} constituents + rent refund.`);
      await loadState();
    } catch (e) {
      setError(formatSolanaTxError(e));
    } finally {
      abortRef.current = null;
      setBusyPhase("");
      submittingRef.current = false;
    }
  }

  async function handleDeployDraftVault() {
    if (submittingRef.current) return;
    if (!address) return onConnectWallet();
    if (!state || !state.testMints.length) return;
    const telemetry = computeDraftTelemetry(draft);
    if (
      !telemetry.meetsMinimumCount ||
      !telemetry.meetsMinEffectiveN ||
      !telemetry.atomicNormal.fitsAtomicTx ||
      telemetry.rejectedCount > 0
    ) {
      setError(
        `Custom vault launch requires ${MIN_BASKET_CONSTITUENTS}–20 tokens, Effective N ≥ 4.0, ≤64 accounts, and 0 active authorities.`,
      );
      return;
    }

    submittingRef.current = true;
    const ctrl = beginTx();
    setError("");
    setBusyPhase("Deploying custom Creator Index (60/40 split) on Devnet…");
    try {
      const connection = makeBrowserRpcConnection();
      const creatorPk = new PublicKey(address);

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

      const cleanName = draft.name.trim().slice(0, 32) || "Custom Meta Index";
      const cleanSymbol = cleanDraftSymbol(draft.ticker, "META");

      const constituents = paired.map((p, idx) => {
        const w = rawWeights[idx] / weightSum;
        const livePx =
          livePxByDevnet.get(p.tm.mint) ??
          (p.tm.mainnetMint === p.draftMint && p.draftPrice > 0
            ? p.draftPrice
            : p.tm.referencePriceUsd);
        const px = Math.max(livePx, 0.000001);
        const rawUnits = Math.max(100, Math.round(((1.0 * w) / px) * 10 ** p.tm.decimals));
        return {
          mint: new PublicKey(p.tm.mint),
          baseUnits: BigInt(rawUnits),
          isToken2022: p.tm.isToken2022,
        };
      });

      const draftSig = `${address}:${cleanName}:${cleanSymbol}:${constituents.map((c) => c.mint.toBase58()).join(",")}`;
      const basketId =
        pendingDraftIdRef.current?.sig === draftSig
          ? pendingDraftIdRef.current.basketId
          : BigInt(nowMsSafe());
      pendingDraftIdRef.current = { sig: draftSig, basketId };

      const capWhole = BigInt(
        Math.max(5_000, Math.min(25_000, Math.round(telemetry.capacityCapUsd || 25_000))),
      );
      const created = buildCreateBasketIx({
        creator: creatorPk,
        basketId,
        tier: TIER_CREATOR_STATIC,
        name: cleanName,
        symbol: cleanSymbol,
        metaTag: draft.metaTag.slice(0, 24) || "custom-meta",
        mintFeeBps: Math.min(50, Math.max(10, draft.mintFeeBps)),
        redeemFeeBps: Math.min(50, Math.max(10, draft.mintFeeBps)),
        streamingFeeBps: Math.min(500, Math.max(25, draft.streamingFeeBps)),
        initialSupplyCapShares: capWhole * SHARE_SCALE,
        constituents,
      });

      const existing = await connection.getAccountInfo(created.basketPda);
      if (!existing) {
        if (constituents.length <= 8) {
          const built = await finalizeUnsignedTx(connection, creatorPk, [
            ComputeBudgetProgram.setComputeUnitLimit({ units: 400_000 }),
            created.ix,
            ...created.ataInitIxs,
          ]);
          const sig = await signSendAndConfirmHttp({
            connection,
            tx: built.transaction,
            lastValidBlockHeight: built.lastValidBlockHeight,
            signTransaction,
            walletAddress: address,
            label: `Deploy $${cleanSymbol} (${constituents.length} coins)`,
            basketAddress: created.basketPda.toBase58(),
            signal: ctrl.signal,
            onStatus: (s) => setBusyPhase(`Deploy $${cleanSymbol}: ${s}`),
          });
          recordSig(sig, `Deploy $${cleanSymbol} (${constituents.length} coins)`);
        } else {
          const altAddr =
            state.sharedMintAltAddress ?? "5SDXjCASn5DWspbXmuo53k4vy9xUxPZWYH77t4nCxjFn";
          const altRes = await connection.getAddressLookupTable(new PublicKey(altAddr));
          const tables: AddressLookupTableAccount[] = altRes.value ? [altRes.value] : [];
          const builtV0 = await finalizeVersionedTx(
            connection,
            creatorPk,
            [ComputeBudgetProgram.setComputeUnitLimit({ units: 450_000 }), created.ix],
            tables,
          );
          const sig = await signSendAndConfirmHttp({
            connection,
            tx: builtV0.transaction,
            lastValidBlockHeight: builtV0.lastValidBlockHeight,
            signTransaction,
            walletAddress: address,
            label: `Deploy $${cleanSymbol} (${constituents.length} coins)`,
            basketAddress: created.basketPda.toBase58(),
            signal: ctrl.signal,
            onStatus: (s) => setBusyPhase(`Deploy $${cleanSymbol}: ${s}`),
          });
          recordSig(sig, `Deploy $${cleanSymbol} (${constituents.length} coins)`);
        }
      }

      if (constituents.length > 8 || existing) {
        setBusyPhase(`Finalizing ${constituents.length} vault token accounts on Devnet…`);
        const finRes = await fetch("/api/devnet/v2-finalize-vault", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ basketPda: created.basketPda.toBase58() }),
        });
        const finJson = (await finRes.json()) as { ok?: boolean; error?: string };
        if (!finRes.ok || !finJson.ok) {
          throw new Error(finJson.error || "Vault ATA setup failed; click Complete Setup to retry.");
        }
      }

      pendingDraftIdRef.current = null;
      onNotify(
        `Deployed ${cleanName} ($${cleanSymbol}) on Solana Devnet! Ready for SOL Zaps.`,
      );
      setSelectedAddress(created.basketPda.toBase58());
      onSelectVaultRoute?.(created.basketPda.toBase58());
      await loadState();
    } catch (e) {
      setError(formatSolanaTxError(e));
    } finally {
      abortRef.current = null;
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
        impliedDepthCapUsd?: number;
        error?: string;
      };
      if (!res.ok || !json.signature) {
        throw new Error(json.error || "Risk keeper refresh failed.");
      }
      recordSig(
        json.signature,
        `CoinGecko Cap Heartbeat ($${(json.impliedDepthCapUsd ?? 0).toLocaleString()})`,
      );
      onNotify(
        `Posted CoinGecko 2% depth cap ($${(json.impliedDepthCapUsd ?? 0).toLocaleString()}) to ${selectedBasket.symbol} for 24h.`,
      );
      await loadState();
    } catch (e) {
      setError(formatSolanaTxError(e));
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
    const ctrl = beginTx();
    setError("");
    setBusyPhase("Harvesting accrued 60/40 fee shares…");
    try {
      const connection = makeBrowserRpcConnection();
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
      const sig = await signSendAndConfirmHttp({
        connection,
        tx: built.transaction,
        lastValidBlockHeight: built.lastValidBlockHeight,
        signTransaction,
        walletAddress: address,
        label: `Harvest 60/40 Fees (${selectedBasket.symbol})`,
        basketAddress: selectedBasket.address,
        signal: ctrl.signal,
        onStatus: (s) => setBusyPhase(`Harvest fees: ${s}`),
      });
      recordSig(sig, `Harvest 60/40 Fees (${selectedBasket.symbol})`);
      onNotify(`Harvested accrued fee shares for ${selectedBasket.symbol}.`);
      await loadState();
    } catch (e) {
      setError(formatSolanaTxError(e));
    } finally {
      abortRef.current = null;
      setBusyPhase("");
      submittingRef.current = false;
    }
  }

  async function handleRefundExpiredZap(zapAddress: string) {
    if (submittingRef.current || !address) return;
    submittingRef.current = true;
    const ctrl = beginTx();
    setError("");
    setBusyPhase("Withdrawing expired SOL Zap escrow…");
    try {
      const connection = makeBrowserRpcConnection();
      const buyerPk = new PublicKey(address);
      const ix = buildWithdrawExpiredZapIx({
        buyer: buyerPk,
        zapOrderPda: new PublicKey(zapAddress),
      });
      const built = await finalizeUnsignedTx(connection, buyerPk, [ix]);
      const sig = await signSendAndConfirmHttp({
        connection,
        tx: built.transaction,
        lastValidBlockHeight: built.lastValidBlockHeight,
        signTransaction,
        walletAddress: address,
        label: "Withdraw Expired Zap",
        signal: ctrl.signal,
        onStatus: (s) => setBusyPhase(`Refund Zap: ${s}`),
      });
      recordSig(sig, "Withdraw Expired Zap");
      onNotify("Refunded 100% of SOL from expired Zap escrow.");
      await loadState();
    } catch (e) {
      setError(formatSolanaTxError(e));
    } finally {
      abortRef.current = null;
      setBusyPhase("");
      submittingRef.current = false;
    }
  }

  function copyPermalink() {
    if (!selectedBasket) return;
    const link = buildVaultSharePermalink(window.location.origin, selectedBasket.id);
    void navigator.clipboard.writeText(link);
    setCopiedShareLink(true);
    onNotify(`Copied Instant Zap & Solana Blink link for ${selectedBasket.name} ($${selectedBasket.symbol}).`);
    setTimeout(() => setCopiedShareLink(false), 2500);
  }

  function postVaultOnX() {
    if (!selectedBasket) return;
    const permalink = buildVaultSharePermalink(window.location.origin, selectedBasket.id);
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

  const isDirectZap = Boolean(focusVaultQuery && focusVaultQuery.trim().length > 0);
  const userSolUi = state ? Number(BigInt(state.userSolLamports || "0")) / 1e9 : 0;
  const liveSolUsd = state?.solPriceUsd && state.solPriceUsd > 1 ? state.solPriceUsd : 155;
  const isMintPaused = Boolean(state?.config?.mintPaused);
  const maxBurnUi = selectedBasket
    ? computeMaxBurnableSharesUi(selectedBasket.userShareBalance)
    : null;
  const showStagedBanner = Boolean(
    !isDirectZap &&
      state?.deployed &&
      !draftDismissed &&
      shouldShowStagedDraftBanner({
        draft,
        connectedAddress: address,
        deployedBaskets: state.baskets,
      }),
  );

  // FOCUSED DIRECT ZAP VIEW (/zap/[id] and /app/vaults/[id]):
  // Zero Live Vaults rail above it, zero clutter — straight to 1-click SOL Zap above the fold.
  if (isDirectZap) {
    const ret24 = selectedBasket?.return24hPct ?? 0;
    const heldRaw = BigInt(selectedBasket?.userShareBalance || "0");
    const estShares = selectedBasket
      ? (
          ((Number(zapSol) || 0) * liveSolUsd * 0.995) /
          Math.max(liveNavPerShareUsd, 0.01)
        ).toFixed(2)
      : "0.00";
    const totalFeePct = selectedBasket
      ? (0.5 + selectedBasket.mintFeeBps / 100).toFixed(2)
      : "0.60";

    return (
      <div className="lab-workspace direct-zap-workspace">
        <div className="direct-zap-shell" ref={stageRef}>
          <div className="direct-zap-topbar">
            <Link
              href="/app/vaults"
              className="direct-zap-back"
              onClick={(e) => {
                if (onBrowseAllVaults) {
                  e.preventDefault();
                  onBrowseAllVaults();
                }
              }}
            >
              <ArrowLeft size={14} /> All Vaults
              {readyBaskets.length > 0 ? ` (${readyBaskets.length})` : ""}
            </Link>

            <div className="direct-zap-top-actions">
              {selectedBasket && (
                <>
                  <button
                    type="button"
                    className="lab-btn-ghost compact"
                    onClick={copyPermalink}
                    title="Copy Instant Zap & Solana Blink link"
                  >
                    {copiedShareLink ? <Check size={13} /> : <Copy size={13} />}
                    {copiedShareLink ? "Copied" : "Copy Link"}
                  </button>
                  <button
                    type="button"
                    className="lab-btn-ghost compact"
                    onClick={postVaultOnX}
                    title="Share on X with live social preview card & Blink"
                  >
                    <Share2 size={13} /> Post X
                  </button>
                </>
              )}
              <button
                type="button"
                className="lab-btn-ghost compact"
                onClick={() => void loadState()}
                disabled={loading}
                aria-label="Refresh vault quote"
                title="Refresh quote"
              >
                <RefreshCw size={13} className={loading ? "spin" : ""} />
              </button>
            </div>
          </div>

          <ApiXrayInspector
            active={xray}
            traces={state?._xray ?? []}
            label="Instant SOL Zap"
          />

          {isMintPaused && (
            <div className="lab-alert-warn" role="alert">
              <Lock size={15} />
              <span>
                <strong>Global Mint Pause is active.</strong> Buying is paused; Sell exits remain
                100% open.{" "}
                <Link href="/app/security" className="inline-explorer-link">
                  Security Console
                </Link>
              </span>
            </div>
          )}

          {error && (
            <div className="lab-alert-error" role="alert">
              {error}
            </div>
          )}

          {busyPhase && (
            <div className="lab-alert-info busy-with-cancel" role="status">
              <span>{busyPhase}</span>
              <button type="button" className="lab-btn-ghost compact" onClick={cancelActiveTx}>
                <X size={13} /> Cancel
              </button>
            </div>
          )}

          {loading && !selectedBasket && (
            <section className="lab-card vault-stage-card direct-zap-card">
              <div className="market-loading">Loading Instant SOL Zap…</div>
            </section>
          )}

          {selectedBasket && (
            <>
              <section className="lab-card vault-stage-card direct-zap-card">
                <div className="direct-zap-header">
                  <div className="direct-zap-title-row">
                    <h1 className="direct-zap-title">{selectedBasket.name}</h1>
                    <span className="meta-symbol-pill">${selectedBasket.symbol}</span>
                  </div>
                  <div className="direct-zap-price-line tabular-nums">
                    <strong className="direct-zap-nav">
                      ${liveNavPerShareUsd.toFixed(4)}
                    </strong>
                    {streamMode && (
                      <span
                        className="ws-live-pill"
                        title={
                          streamMode === "ws"
                            ? "Streaming real-time ticks from CoinGecko WebSocket G1"
                            : "Live CoinGecko Pro SDK feed"
                        }
                      >
                        <i /> {streamMode === "ws" ? "LIVE WS" : "LIVE"}
                      </span>
                    )}
                    <span className={ret24 > 0 ? "lab-pos" : ret24 < 0 ? "lab-neg" : "lab-muted"}>
                      {ret24 > 0 ? "+" : ""}
                      {ret24.toFixed(2)}% 24h
                    </span>
                    <span className="direct-zap-dot">·</span>
                    <span>{selectedBasket.constituents.length} Memes</span>
                    {heldRaw > 0n && (
                      <>
                        <span className="direct-zap-dot">·</span>
                        <span className="vault-owned-pill">
                          {formatShares(selectedBasket.userShareBalance)} held
                        </span>
                      </>
                    )}
                  </div>
                </div>

                {selectedBasket.vaultReady === false && (
                  <div className="compose-gate-warning" style={{ marginBottom: "14px" }}>
                    <AlertTriangle size={16} />
                    <span>
                      Finish 1-click vault token setup ({selectedBasket.initializedVaultAtas ?? 0}/
                      {selectedBasket.constituents.length} ready, 0 popups) to enable SOL Zaps.
                    </span>
                    <button
                      type="button"
                      className="meta-btn-primary"
                      disabled={Boolean(busyPhase)}
                      onClick={() =>
                        void handleFinalizeVault(selectedBasket.address, selectedBasket.symbol)
                      }
                    >
                      <Wrench size={14} /> Complete Setup
                    </button>
                  </div>
                )}

                <div className="lane-tabs two-doors" role="tablist" aria-label="Zap or sell">
                  <button
                    type="button"
                    role="tab"
                    aria-selected={door === "zap"}
                    className={door === "zap" ? "active" : ""}
                    onClick={() => setDoor("zap")}
                  >
                    <Zap size={15} /> Buy with SOL
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={door === "redeem"}
                    className={door === "redeem" ? "active" : ""}
                    onClick={() => setDoor("redeem")}
                  >
                    <Flame size={15} /> Sell
                  </button>
                </div>

                {door === "zap" && (
                  <div className="vault-ticket-body direct-zap-body">
                    <div className="lab-field-row">
                      <label htmlFor="zap-sol-input">Spend SOL</label>
                      <span className="lab-muted tabular-nums">
                        {address ? `Balance: ${userSolUi.toFixed(3)} SOL` : "Solana Devnet"}
                      </span>
                    </div>

                    <div className="direct-zap-input-wrap">
                      <input
                        id="zap-sol-input"
                        type="number"
                        step="0.05"
                        min="0.01"
                        max="25"
                        value={zapSol}
                        onChange={(e) => setZapSol(e.target.value)}
                        className="lab-input direct-zap-input tabular-nums"
                      />
                      <span className="direct-zap-unit">SOL</span>
                    </div>

                    <div className="zap-presets-4 tabular-nums">
                      {[
                        { val: "0.1", label: "0.1 SOL" },
                        { val: "0.25", label: "0.25 SOL" },
                        { val: "0.5", label: "0.5 SOL" },
                        { val: "1.0", label: "1 SOL" },
                      ].map((preset) => (
                        <button
                          key={preset.val}
                          type="button"
                          className={zapSol === preset.val ? "chip active" : "chip"}
                          onClick={() => setZapSol(preset.val)}
                        >
                          {preset.label}
                        </button>
                      ))}
                    </div>

                    <div className="direct-zap-quote-row tabular-nums">
                      <span>
                        You receive{" "}
                        <strong>
                          ~{estShares} ${selectedBasket.symbol}
                        </strong>
                      </span>
                      <span className="lab-muted">
                        Fee {totalFeePct}%
                        {selectedBasket.tier === 1 ? " · 60% creator" : ""}
                      </span>
                    </div>

                    <button
                      type="button"
                      className="lab-btn-primary full-width vault-primary-cta direct-zap-cta"
                      disabled={
                        Boolean(busyPhase) ||
                        !state?.deployed ||
                        isMintPaused ||
                        selectedBasket.vaultReady === false
                      }
                      onClick={() => void handleZapSol()}
                    >
                      <Zap size={17} />{" "}
                      {isMintPaused
                        ? "Buying Paused by Guardian"
                        : address
                          ? `Zap ${zapSol} SOL into $${selectedBasket.symbol}`
                          : `Connect Wallet to Zap $${selectedBasket.symbol}`}
                    </button>
                  </div>
                )}

                {door === "redeem" && (
                  <div className="vault-ticket-body direct-zap-body">
                    <div className="lab-field-row">
                      <label htmlFor="burn-share-input">Shares to Sell (min 1.0)</label>
                      <span className="lab-muted tabular-nums">
                        Held: {formatShares(selectedBasket.userShareBalance)}{" "}
                        {selectedBasket.symbol}
                      </span>
                    </div>

                    <div className="preset-row">
                      <input
                        id="burn-share-input"
                        type="number"
                        step="0.1"
                        min="1"
                        value={burnSharesInput}
                        onChange={(e) => setBurnSharesInput(e.target.value)}
                        className="lab-input tabular-nums"
                      />
                      {["1", "2", "5"].map((p) => (
                        <button
                          key={p}
                          type="button"
                          className={burnSharesInput === p ? "chip active" : "chip"}
                          onClick={() => setBurnSharesInput(p)}
                        >
                          {p}
                        </button>
                      ))}
                      {maxBurnUi && (
                        <button
                          type="button"
                          className={burnSharesInput === maxBurnUi ? "chip active" : "chip"}
                          onClick={() => setBurnSharesInput(maxBurnUi)}
                        >
                          Max ({maxBurnUi})
                        </button>
                      )}
                    </div>

                    <p className="ticket-helper-note">
                      Unstoppable exit: burns shares and delivers all{" "}
                      {selectedBasket.constituents.length} underlying coins directly to your wallet.
                    </p>

                    <button
                      type="button"
                      className="lab-btn-primary full-width vault-primary-cta direct-zap-cta"
                      disabled={Boolean(busyPhase) || !state?.deployed}
                      onClick={() => void handleBurnAndClaim()}
                    >
                      <Flame size={16} /> Sell {burnSharesInput} {selectedBasket.symbol} &amp; Claim
                      Coins
                    </button>
                  </div>
                )}

                {state && state.userClaims.length > 0 && (
                  <div className="open-claims-box tabular-nums">
                    <h3 className="lab-h3">Pending Coin Claims</h3>
                    {state.userClaims.map((cl) => {
                      const bMatch = state.baskets.find((b) => b.address === cl.basket);
                      return (
                        <div key={cl.address} className="open-order-row">
                          <span>
                            {bMatch ? `$${bMatch.symbol}` : cl.basket.slice(0, 6)} · Claim #
                            {cl.claimNonce}
                          </span>
                          <button
                            type="button"
                            className="row-add-btn"
                            disabled={Boolean(busyPhase)}
                            onClick={() => void handleClaimOpenClaim(cl)}
                          >
                            Claim Coins
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}

                {state && state.userZaps.length > 0 && (
                  <div className="open-orders-box tabular-nums">
                    <h3 className="lab-h3">Open SOL Zap Escrows</h3>
                    {state.userZaps.map((z) => {
                      const expired = nowMs / 1000 > z.expiresAt;
                      return (
                        <div key={z.address} className="open-order-row">
                          <span>
                            {(Number(z.lamportsEscrowed) / 1e9).toFixed(3)} SOL ·{" "}
                            {expired ? "Expired" : "Filling…"}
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

                {txLog.length > 0 && (
                  <div className="tx-journal-box tabular-nums">
                    <h3 className="lab-h3">Recent Transactions</h3>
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

                <div className="vault-pro-toggle-bar">
                  <div className="starter-token-strip">
                    {selectedBasket.constituents.slice(0, 6).map((c) => (
                      <span key={c.mint} className="starter-tok-chip">
                        {c.symbol}
                      </span>
                    ))}
                    {selectedBasket.constituents.length > 6 && (
                      <span className="starter-tok-chip muted">
                        +{selectedBasket.constituents.length - 6}
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    className="text-link-btn"
                    aria-expanded={showProDrawer}
                    onClick={() => setShowProDrawer((v) => !v)}
                  >
                    <Layers size={13} /> Details &amp; Pro Mint{" "}
                    {showProDrawer ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                  </button>
                </div>
              </section>

              {showProDrawer && state && (
                <section className="lab-card vault-pro-drawer">
                  <div className="vault-kpi-strip clean-three tabular-nums" style={{ marginBottom: "16px" }}>
                    <div className="safety-meter-box">
                      <span>Your Balance</span>
                      <strong className="lab-pos">
                        {formatShares(selectedBasket.userShareBalance)} {selectedBasket.symbol}
                      </strong>
                      <small>Wallet: {userSolUi.toFixed(3)} SOL</small>
                    </div>
                    <div className="safety-meter-box">
                      <span>Vault TVL</span>
                      <strong>{formatCompactUsd(selectedBasket.tvlUsd)}</strong>
                      <small>
                        2% safe cap: {formatCompactUsd(selectedBasket.coingeckoDepthCapUsd)}
                      </small>
                    </div>
                    <div className="safety-meter-box">
                      <span>
                        {selectedBasket.tier === 1 ? "Creator Earned (60%)" : "Vault Tier"}
                      </span>
                      <strong className="lab-pos">
                        {selectedBasket.tier === 1
                          ? `$${(selectedBasket.creatorTotalEarnedUsd ?? 0).toFixed(2)}`
                          : "Flagship"}
                      </strong>
                      <small>Cap {formatExpiryCountdown(selectedBasket.capExpiresAt, nowMs)}</small>
                    </div>
                  </div>

                  <div className="vault-pro-mint-box">
                    <div>
                      <h3 className="lab-h2">Pro / Arbitrage: In-Kind Atomic Mint</h3>
                      <p className="lab-muted">
                        Deposit all {selectedBasket.constituents.length} underlying tokens in 1
                        zero-oracle Solana transaction — or fund free Devnet test tokens in 1 click
                        (0 popups).
                      </p>
                    </div>

                    <div className="preset-row" style={{ marginTop: "10px" }}>
                      <input
                        id="mint-share-input"
                        type="number"
                        step="1"
                        min="1"
                        max="5000"
                        value={mintSharesInput}
                        onChange={(e) => setMintSharesInput(e.target.value)}
                        className="lab-input tabular-nums"
                        aria-label="Shares to atomic mint"
                      />
                      {["5", "10", "25", "100"].map((p) => (
                        <button
                          key={p}
                          type="button"
                          className={mintSharesInput === p ? "chip active" : "chip"}
                          onClick={() => setMintSharesInput(p)}
                        >
                          {p} Shares
                        </button>
                      ))}
                    </div>

                    <div className="dual-btn-row" style={{ marginTop: "10px" }}>
                      <button
                        type="button"
                        className="lab-btn-ghost"
                        disabled={Boolean(busyPhase) || !state.deployed}
                        onClick={() => void handleJudgeFaucet()}
                      >
                        <Sparkles size={14} /> 1. 1-Click Devnet Faucet (0 Popups)
                      </button>
                      <button
                        type="button"
                        className="lab-btn-primary"
                        disabled={
                          Boolean(busyPhase) ||
                          !state.deployed ||
                          isMintPaused ||
                          selectedBasket.vaultReady === false
                        }
                        onClick={() => void handleAtomicMint()}
                      >
                        <Layers size={14} /> 2. Atomic Mint {mintSharesInput}{" "}
                        {selectedBasket.symbol}
                      </button>
                    </div>
                  </div>

                  <div className="lab-card-head" style={{ marginTop: "18px" }}>
                    <div>
                      <h3 className="lab-h2">
                        Underlying Coins ({selectedBasket.constituents.length})
                      </h3>
                      <p className="lab-muted tabular-nums">
                        Vault PDA{" "}
                        <a
                          href={`https://explorer.solana.com/address/${selectedBasket.address}?cluster=devnet`}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-explorer-link"
                        >
                          {selectedBasket.address.slice(0, 6)}…{selectedBasket.address.slice(-4)}{" "}
                          <ExternalLink size={11} />
                        </a>
                      </p>
                    </div>
                    <div className="lab-header-actions">
                      <button
                        type="button"
                        className="lab-btn-ghost compact"
                        disabled={Boolean(busyPhase)}
                        onClick={() => void handleRefreshDepthCap()}
                      >
                        <RefreshCw size={13} /> Refresh 24h Cap
                      </button>
                      <button
                        type="button"
                        className="lab-btn-ghost compact"
                        disabled={
                          Boolean(busyPhase) ||
                          BigInt(selectedBasket.pendingFeeShares || "0") <= 0n
                        }
                        onClick={() => void handleDistributeFees()}
                      >
                        <Sparkles size={13} /> Harvest 60/40 Fees
                      </button>
                    </div>
                  </div>

                  <div className="constituent-scroll-wrap">
                    <table className="lab-table tabular-nums">
                      <thead>
                        <tr>
                          <th>Token</th>
                          <th>Standard</th>
                          <th className="num">Units / Share</th>
                          <th className="num">CoinGecko Price</th>
                          <th className="num">Value / Share</th>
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
                                <span
                                  className={c.isToken2022 ? "std-pill t22" : "std-pill spl"}
                                >
                                  {c.isToken2022 ? "Token-2022" : "SPL"}
                                </span>
                              </td>
                              <td className="num">
                                {effUnits.toLocaleString("en-US", {
                                  maximumFractionDigits: 4,
                                })}
                              </td>
                              <td className="num">
                                ${c.priceUsd < 0.01 ? c.priceUsd.toFixed(6) : c.priceUsd.toFixed(3)}
                              </td>
                              <td className="num">${c.sliceUsd.toFixed(4)}</td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>

                  <CoinGeckoAttribution mode="both" />
                </section>
              )}
            </>
          )}
        </div>
      </div>
    );
  }

  // DIRECTORY VIEW (/app/vaults): Clean browseable grid where clicking any card opens Direct Zap (/zap/[id])
  return (
    <div className="lab-workspace">
      <div className="lab-header-row">
        <div>
          <h1>
            <Chrome>Live</Chrome> <Neon className="h1-punch">meme vaults</Neon>
          </h1>
          <p className="lab-lead">
            Pick any Solana meme basket to open Instant SOL Zap in 1 click.
          </p>
        </div>
        <div className="lab-header-actions">
          <label className="vault-rail-search">
            <Search size={13} />
            <input
              type="text"
              placeholder="Filter ticker…"
              value={vaultFilter}
              onChange={(e) => setVaultFilter(e.target.value)}
              aria-label="Filter vaults by name or ticker"
            />
          </label>
          <button
            type="button"
            className="lab-btn-ghost"
            onClick={() => void loadState()}
            disabled={loading}
          >
            <RefreshCw size={14} className={loading ? "spin" : ""} /> Refresh
          </button>
        </div>
      </div>

      <ApiXrayInspector
        active={xray}
        traces={state?._xray ?? []}
        label="Solana Devnet Vault Directory"
      />

      {isMintPaused && (
        <div className="lab-alert-warn" role="alert">
          <Lock size={15} />
          <span>
            <strong>Global Mint Pause is active on Devnet.</strong> New SOL Zaps and Mints are
            paused; unconditional Burn &amp; Claim exits remain 100% open.{" "}
            <Link href="/app/security" className="inline-explorer-link">
              Manage in Security Console
            </Link>
          </span>
        </div>
      )}

      {showStagedBanner && (
        <div className="staged-recipe-banner">
          <div>
            <strong>
              Staged Draft ({address ? `${address.slice(0, 4)}…${address.slice(-4)}` : "Guest"}):{" "}
              {draft.name} (${draft.ticker})
            </strong>
            <span>
              {" "}
              · {draft.items.length} coins · Mint {(draft.mintFeeBps / 100).toFixed(2)}% (60%
              creator) · Stream {(draft.streamingFeeBps / 100).toFixed(2)}%/yr
            </span>
          </div>
          <div className="lab-header-actions">
            <button
              type="button"
              className="lab-btn-primary"
              disabled={Boolean(busyPhase)}
              onClick={() => void handleDeployDraftVault()}
            >
              <Sparkles size={14} /> Deploy Custom Vault (1 Sig)
            </button>
            <button
              type="button"
              className="lab-btn-ghost compact"
              onClick={() => setDraftDismissed(true)}
              aria-label="Dismiss staged draft banner"
            >
              <X size={13} /> Hide
            </button>
          </div>
        </div>
      )}

      {!loading && state && !state.deployed && (
        <div className="staged-recipe-banner">
          <HostBubble
            line={{
              who: "porky",
              text: `ajey_vault_v2 (${state.programId.slice(0, 8)}…) is waiting for deployment on this RPC.`,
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
        <div className="lab-alert-info busy-with-cancel" role="status">
          <span>{busyPhase}</span>
          <button type="button" className="lab-btn-ghost compact" onClick={cancelActiveTx}>
            <X size={13} /> Cancel
          </button>
        </div>
      )}

      {myIncompleteBaskets.length > 0 && (
        <div className="vault-incomplete-box" style={{ marginBottom: "18px" }}>
          <div className="vault-incomplete-head">
            <Wrench size={13} />
            <strong>Your Incomplete Vaults ({myIncompleteBaskets.length})</strong>
          </div>
          <p className="lab-sub">
            Vault PDA was created on-chain, but constituent token accounts need 1-click
            initialization (0 popups) before public trading.
          </p>
          {myIncompleteBaskets.map((b) => (
            <div key={b.address} className="vault-incomplete-row">
              <button
                type="button"
                className="vault-incomplete-select"
                onClick={() => selectVault(b)}
              >
                <span>
                  {b.name} (${b.symbol})
                </span>
                <small>
                  {b.initializedVaultAtas ?? 0}/{b.constituents.length} ATAs ·{" "}
                  {b.address.slice(0, 6)}…
                </small>
              </button>
              <button
                type="button"
                className="row-add-btn"
                disabled={Boolean(busyPhase)}
                onClick={() => void handleFinalizeVault(b.address, b.symbol)}
              >
                Complete Setup
              </button>
            </div>
          ))}
        </div>
      )}

      {loading && !state && (
        <div className="market-loading">Loading Live Meme Vaults…</div>
      )}

      {state && (
        <div className="vault-browse-grid" role="list" aria-label="Live meme index vaults">
          {filteredReadyBaskets.map((b) => {
            const ret = b.return24hPct ?? 0;
            const owned = BigInt(b.userShareBalance || "0") > 0n;
            return (
              <button
                key={b.address}
                type="button"
                className="vault-browse-card"
                onClick={() => selectVault(b)}
              >
                <div className="vault-browse-top">
                  <div className="vault-browse-title">
                    <strong>{b.name}</strong>
                    <span className="meta-symbol-pill">${b.symbol}</span>
                  </div>
                  <strong className="vault-browse-nav tabular-nums">
                    ${b.navPerShareUsd.toFixed(4)}
                  </strong>
                </div>

                <div className="starter-token-strip">
                  {b.constituents.slice(0, 5).map((c) => (
                    <span key={c.mint} className="starter-tok-chip">
                      {c.symbol}
                    </span>
                  ))}
                  {b.constituents.length > 5 && (
                    <span className="starter-tok-chip muted">+{b.constituents.length - 5}</span>
                  )}
                </div>

                <div className="vault-browse-foot tabular-nums">
                  <div className="vault-browse-metrics">
                    <span className={ret > 0 ? "lab-pos" : ret < 0 ? "lab-neg" : "lab-muted"}>
                      {ret > 0 ? "+" : ""}
                      {ret.toFixed(2)}% 24h
                    </span>
                    <span>·</span>
                    <span>{b.constituents.length} memes</span>
                    {owned ? (
                      <>
                        <span>·</span>
                        <span className="vault-owned-pill">
                          {formatShares(b.userShareBalance)} held
                        </span>
                      </>
                    ) : (
                      <>
                        <span>·</span>
                        <span className="lab-muted">{formatCompactUsd(b.tvlUsd)} TVL</span>
                      </>
                    )}
                  </div>
                  <span className="vault-browse-cta">
                    <Zap size={13} /> Zap SOL <ArrowRight size={13} />
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
