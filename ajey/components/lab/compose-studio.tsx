"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  Award,
  Check,
  Copy,
  Dices,
  Download,
  ExternalLink,
  Play,
  Share2,
  ShieldCheck,
  Sparkles,
  Trash2,
  X,
  Zap,
} from "lucide-react";
import {
  AddressLookupTableAccount,
  ComputeBudgetProgram,
  PublicKey,
} from "@solana/web3.js";
import { HostBubble } from "@/components/app/hosts";
import { Chrome, Neon } from "@/components/landing/ui";
import {
  makeBrowserRpcConnection,
  signSendAndConfirmHttp,
  type SignableTx,
} from "@/lib/solana/tx-executor";
import {
  ApiXrayInspector,
  CoinGeckoAttribution,
  type XrayTraceItem,
} from "./attribution";
import {
  cleanDraftSymbol,
  computeDraftTelemetry,
  formatCompactUsd,
  formatTokenPrice,
  MIN_BASKET_CONSTITUENTS,
  type BasketDraft,
  type SleeveAsset,
} from "./basket-state";
import type { BacktestSummary } from "@/lib/coingecko/discovery";
import type { WeightingRule } from "@/lib/coingecko/risk-engine";
import {
  MEME_NAME_SPINNER_POOL,
  STARTER_MEME_INDEXES,
  buildVaultSharePermalink,
  buildVaultXShareUrl,
  type StarterIndexPack,
} from "@/lib/starter-indexes";
import {
  SHARE_SCALE,
  TIER_CREATOR_STATIC,
  buildCreateBasketIx,
  finalizeUnsignedTx,
  finalizeVersionedTx,
  type V2TestMintMeta,
} from "@/lib/solana/vault-v2";
import { formatSolanaTxError } from "@/lib/solana/wallet-connector";

type Props = {
  draft: BasketDraft;
  xray: boolean;
  address: string;
  onConnectWallet: () => void;
  signTransaction: <T extends SignableTx>(tx: T) => Promise<T>;
  onChangeDraft: (updater: (prev: BasketDraft) => BasketDraft) => void;
  onLoadCult20: (openComposerAfter?: boolean) => Promise<void>;
  onLoadStarterPack: (pack: StarterIndexPack, openComposerAfter?: boolean) => Promise<void>;
  onOpenVaults: (focusBasketAddress?: string) => void;
  onOpenLeaderboards: () => void;
  onBackToDiscover: () => void;
  onNotify: (msg: string) => void;
};

type LaunchedVaultReceipt = {
  basketPda: string;
  shareMint: string;
  name: string;
  symbol: string;
  constituentCount: number;
  signature: string;
};

function BacktestChart({ summary }: { summary: BacktestSummary }) {
  const pts = summary.points;
  if (pts.length < 2) return null;

  const allValues = pts.flatMap((p) =>
    [p.basketNav, p.singleCoinMedianNav, p.benchmarkNav].filter(
      (v): v is number => v !== null && Number.isFinite(v),
    ),
  );
  const lo = Math.min(...allValues) * 0.96;
  const hi = Math.max(...allValues) * 1.04;
  const span = hi - lo || 1;
  const W = 760;
  const H = 220;
  const padX = 16;
  const padY = 18;

  const toPath = (pick: (p: (typeof pts)[number]) => number | null) =>
    pts
      .map((p, i) => {
        const v = pick(p);
        if (v === null) return "";
        const x = padX + (i / (pts.length - 1)) * (W - padX * 2);
        const y = H - padY - ((v - lo) / span) * (H - padY * 2);
        return `${i === 0 ? "M" : "L"}${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .filter(Boolean)
      .join(" ");

  const basketPath = toPath((p) => p.basketNav);
  const medianPath = toPath((p) => p.singleCoinMedianNav);
  const solPath = toPath((p) => p.benchmarkNav);
  const base100Y = H - padY - ((100 - lo) / span) * (H - padY * 2);

  return (
    <div className="bt-chart-box">
      <div className="bt-legend">
        <span className="leg-basket">
          <i /> Basket Net NAV ($100 base, after k)
        </span>
        <span className="leg-median">
          <i /> Single-Coin Median
        </span>
        <span className="leg-sol">
          <i /> SOL Benchmark
        </span>
      </div>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="bt-svg"
        role="img"
        aria-label="Historical basket backtest vs single coin median and SOL"
      >
        <line
          x1={padX}
          x2={W - padX}
          y1={base100Y}
          y2={base100Y}
          stroke="rgba(255,244,251,0.16)"
          strokeDasharray="4 4"
        />
        {solPath && (
          <path
            d={solPath}
            fill="none"
            stroke="rgba(185,140,255,0.65)"
            strokeWidth="1.6"
            strokeDasharray="3 3"
          />
        )}
        <path
          d={medianPath}
          fill="none"
          stroke="var(--bear)"
          strokeWidth="1.8"
          strokeDasharray="6 4"
        />
        <path d={basketPath} fill="none" stroke="var(--aqua)" strokeWidth="2.6" />
      </svg>
      <div className="bt-axis">
        <span>{pts[0]?.date}</span>
        <span>Base = $100.00 · Fixed units · Survivorship-inclusive pool OHLCV</span>
        <span>{pts[pts.length - 1]?.date}</span>
      </div>
    </div>
  );
}

export default function ComposeStudio({
  draft,
  xray,
  address,
  onConnectWallet,
  signTransaction,
  onChangeDraft,
  onLoadCult20,
  onLoadStarterPack,
  onOpenVaults,
  onOpenLeaderboards,
  onBackToDiscover,
  onNotify,
}: Props) {
  const telemetry = computeDraftTelemetry(draft);
  const [days, setDays] = useState<30 | 90 | 180>(90);
  const [btLoading, setBtLoading] = useState(false);
  const [btError, setBtError] = useState("");
  const [btSummary, setBtSummary] = useState<BacktestSummary | null>(null);
  const [btTraces, setBtTraces] = useState<XrayTraceItem[]>([]);
  const [showLegQuotes, setShowLegQuotes] = useState(false);
  const [allocUsd, setAllocUsd] = useState("1000");
  const [spinIdx, setSpinIdx] = useState(0);
  const [deployBusy, setDeployBusy] = useState("");
  const [deployError, setDeployError] = useState("");
  const [launchedReceipt, setLaunchedReceipt] = useState<LaunchedVaultReceipt | null>(null);
  const [copiedKind, setCopiedKind] = useState<"link" | "blink" | null>(null);
  const submittingRef = useRef(false);
  const abortRef = useRef<AbortController | null>(null);
  const pendingDraftIdRef = useRef<{ sig: string; basketId: bigint } | null>(null);

  // Isolate transient launch receipt & errors whenever connected wallet changes
  useEffect(() => {
    pendingDraftIdRef.current = null;
    const t = setTimeout(() => {
      setLaunchedReceipt(null);
      setDeployError("");
      setBtError("");
    }, 0);
    return () => clearTimeout(t);
  }, [address]);

  function cancelDeploy() {
    abortRef.current?.abort();
    abortRef.current = null;
    submittingRef.current = false;
    setDeployBusy("");
    setDeployError("Deployment cancelled. You can safely retry.");
  }

  const runBacktest = useCallback(
    async (horizon: 30 | 90 | 180) => {
      if (!draft.items.length) return;
      setBtLoading(true);
      setBtError("");
      try {
        const res = await fetch("/api/cg/backtest", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            constituents: draft.items.map((i) => ({
              mint: i.mint,
              symbol: i.symbol,
              mcap: i.marketCapUsd > 0 ? i.marketCapUsd : Math.max(1, i.liquidityUsd * 4),
              primaryPoolAddress: i.primaryPoolAddress,
            })),
            rule: draft.rule,
            maxCap: draft.maxCapPct / 100,
            sleeve:
              draft.sleevePct > 0
                ? { asset: draft.sleeveAsset, pct: draft.sleevePct }
                : undefined,
            days: horizon,
            annualStreamingFeeBps: draft.streamingFeeBps,
            zapEachWayFeeBps: telemetry.allInUserEntryBps,
          }),
        });
        const json = await res.json();
        if (!res.ok) throw new Error(json.error || "Backtest failed.");
        setBtSummary(json.summary);
        setBtTraces(json._xray ?? []);
      } catch (e) {
        setBtError(e instanceof Error ? e.message : "Backtest failed.");
      } finally {
        setBtLoading(false);
      }
    },
    [
      draft.items,
      draft.maxCapPct,
      draft.rule,
      draft.sleeveAsset,
      draft.sleevePct,
      draft.streamingFeeBps,
      telemetry.allInUserEntryBps,
    ],
  );

  useEffect(() => {
    const t = setTimeout(() => {
      if (draft.items.length >= 2) {
        void runBacktest(days);
      } else {
        setBtSummary(null);
      }
    }, 0);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [days, draft.rule, draft.maxCapPct, draft.sleeveAsset, draft.sleevePct, draft.items.length]);

  function handleSpinMemeName() {
    const next = (spinIdx + 1) % MEME_NAME_SPINNER_POOL.length;
    setSpinIdx(next);
    const chosen = MEME_NAME_SPINNER_POOL[next];
    onChangeDraft((d) => ({
      ...d,
      name: chosen.name,
      ticker: chosen.ticker,
      metaTag: chosen.metaTag,
    }));
    onNotify(`Rolled meme ticker: ${chosen.name} ($${chosen.ticker})`);
  }

  async function handleLaunchCustomVaultOnChain() {
    if (submittingRef.current) return;
    if (!address) return onConnectWallet();
    if (draft.items.length < MIN_BASKET_CONSTITUENTS) {
      setDeployError(`Pick at least ${MIN_BASKET_CONSTITUENTS} memes first.`);
      return;
    }

    submittingRef.current = true;
    abortRef.current?.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    setDeployError("");
    setDeployBusy("Fetching live CoinGecko prices & Solana Devnet mint registry…");
    try {
      const regRes = await fetch("/api/v2/baskets", { cache: "no-store" });
      const regJson = (await regRes.json()) as {
        deployed?: boolean;
        config?: { mintPaused?: boolean } | null;
        sharedMintAltAddress?: string | null;
        testMints?: V2TestMintMeta[];
        baskets?: Array<{
          constituents: Array<{ mint: string; priceUsd: number }>;
        }>;
        error?: string;
      };
      if (!regRes.ok || !regJson.testMints?.length) {
        throw new Error(regJson.error || "Unable to load Devnet vault registry.");
      }

      // Live CoinGecko price map across devnet mirror mints
      const livePxByDevnetMint = new Map<string, number>();
      for (const b of regJson.baskets ?? []) {
        for (const c of b.constituents ?? []) {
          if (c.priceUsd > 0) livePxByDevnetMint.set(c.mint, c.priceUsd);
        }
      }

      const usedDevnet = new Set<string>();
      const count = Math.min(draft.items.length, 20, regJson.testMints.length);
      const paired: Array<{ draftMint: string; draftPrice: number; tm: V2TestMintMeta }> = [];

      for (let i = 0; i < count; i++) {
        const item = draft.items[i];
        const exact = regJson.testMints.find(
          (tm) =>
            !usedDevnet.has(tm.mint) &&
            (tm.mainnetMint === item.mint ||
              tm.symbol.toUpperCase() === item.symbol.toUpperCase()),
        );
        const fallback = regJson.testMints.find((tm) => !usedDevnet.has(tm.mint));
        const chosen = exact ?? fallback;
        if (chosen) {
          usedDevnet.add(chosen.mint);
          paired.push({
            draftMint: item.mint,
            draftPrice: item.priceUsd,
            tm: chosen,
          });
        }
      }

      // Strictly normalize weights across all mapped constituents so sum(w_hat) === 1.0000 ($1.0000 inception NAV)
      const rawWeights = paired.map(
        (p) => telemetry.weightsByMint[p.draftMint] || 1 / paired.length,
      );
      const weightSum = rawWeights.reduce((s, w) => s + w, 0) || 1;

      const constituents = paired.map((p, idx) => {
        const normWeight = rawWeights[idx] / weightSum;
        const livePx =
          livePxByDevnetMint.get(p.tm.mint) ??
          (p.tm.mainnetMint === p.draftMint && p.draftPrice > 0
            ? p.draftPrice
            : p.tm.referencePriceUsd);
        const safePx = Math.max(livePx, 0.000001);
        const rawUnits = Math.max(
          100,
          Math.round(((1.0 * normWeight) / safePx) * 10 ** p.tm.decimals),
        );
        return {
          mint: new PublicKey(p.tm.mint),
          baseUnits: BigInt(rawUnits),
          isToken2022: p.tm.isToken2022,
        };
      });

      const connection = makeBrowserRpcConnection();
      const creatorPk = new PublicKey(address);
      const cleanName = draft.name.trim().slice(0, 32) || "Custom Meme Index";
      const cleanSymbol = cleanDraftSymbol(draft.ticker, "META");

      // Reuse deterministic draft basketId across retries so a retry never spawns duplicate vaults or double-pays rent
      const draftSig = `${address}:${cleanName}:${cleanSymbol}:${constituents.map((c) => c.mint.toBase58()).join(",")}`;
      let basketId: bigint;
      if (pendingDraftIdRef.current?.sig === draftSig) {
        basketId = pendingDraftIdRef.current.basketId;
      } else {
        basketId = BigInt(Date.now());
        pendingDraftIdRef.current = { sig: draftSig, basketId };
      }

      const capWhole = BigInt(
        Math.max(5_000, Math.min(25_000, Math.round(telemetry.capacityCapUsd || 25_000))),
      );

      const created = buildCreateBasketIx({
        creator: creatorPk,
        basketId,
        tier: TIER_CREATOR_STATIC,
        name: cleanName,
        symbol: cleanSymbol,
        metaTag: draft.metaTag.slice(0, 24) || "creator-meme",
        mintFeeBps: Math.min(50, Math.max(10, draft.mintFeeBps)),
        redeemFeeBps: Math.min(50, Math.max(10, draft.mintFeeBps)),
        streamingFeeBps: Math.min(500, Math.max(25, draft.streamingFeeBps)),
        initialSupplyCapShares: capWhole * SHARE_SCALE,
        constituents,
      });

      let createSig = "";
      const existingBasket = await connection.getAccountInfo(created.basketPda);

      if (!existingBasket) {
        if (constituents.length <= 8) {
          setDeployBusy(
            `Approve creation of $${cleanSymbol} (${constituents.length} memes) in wallet…`,
          );
          const built = await finalizeUnsignedTx(connection, creatorPk, [
            ComputeBudgetProgram.setComputeUnitLimit({ units: 400_000 }),
            created.ix,
            ...created.ataInitIxs,
          ]);
          createSig = await signSendAndConfirmHttp({
            connection,
            tx: built.transaction,
            lastValidBlockHeight: built.lastValidBlockHeight,
            signTransaction,
            walletAddress: address,
            label: `Deploy $${cleanSymbol} (${constituents.length} coins)`,
            basketAddress: created.basketPda.toBase58(),
            signal: ctrl.signal,
            onStatus: (s) => setDeployBusy(`$${cleanSymbol}: ${s}`),
          });
        } else {
          // 9..20 constituents: 1 single wallet signature via v0 + shared Devnet ALT,
          // then server keeper permissionlessly initializes all vault ATAs with ZERO extra popups!
          const altAddr =
            regJson.sharedMintAltAddress ?? "5SDXjCASn5DWspbXmuo53k4vy9xUxPZWYH77t4nCxjFn";
          const altRes = await connection.getAddressLookupTable(new PublicKey(altAddr));
          const tables: AddressLookupTableAccount[] = altRes.value ? [altRes.value] : [];

          setDeployBusy(
            `Approve 1-click deployment of $${cleanSymbol} (${constituents.length} memes) in wallet…`,
          );
          const builtV0 = await finalizeVersionedTx(
            connection,
            creatorPk,
            [ComputeBudgetProgram.setComputeUnitLimit({ units: 450_000 }), created.ix],
            tables,
          );
          createSig = await signSendAndConfirmHttp({
            connection,
            tx: builtV0.transaction,
            lastValidBlockHeight: builtV0.lastValidBlockHeight,
            signTransaction,
            walletAddress: address,
            label: `Deploy $${cleanSymbol} (${constituents.length} coins)`,
            basketAddress: created.basketPda.toBase58(),
            signal: ctrl.signal,
            onStatus: (s) => setDeployBusy(`$${cleanSymbol}: ${s}`),
          });
        }
      }

      // Permissionlessly ensure all vault constituent ATAs exist on Devnet (0 extra user wallet popups!)
      if (constituents.length > 8 || existingBasket) {
        setDeployBusy(`Finalizing ${constituents.length} vault token accounts on Solana Devnet…`);
        const finRes = await fetch("/api/devnet/v2-finalize-vault", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ basketPda: created.basketPda.toBase58() }),
        });
        const finJson = (await finRes.json()) as {
          ok?: boolean;
          signatures?: string[];
          error?: string;
        };
        if (!finRes.ok || !finJson.ok) {
          throw new Error(
            finJson.error ||
              "Vault PDA created on-chain, but token account finalization is still pending. Open Vaults to finish setup.",
          );
        }
        if (!createSig && finJson.signatures?.[0]) {
          createSig = finJson.signatures[0];
        }
      }

      pendingDraftIdRef.current = null;
      setLaunchedReceipt({
        basketPda: created.basketPda.toBase58(),
        shareMint: created.shareMintPda.toBase58(),
        name: cleanName,
        symbol: cleanSymbol,
        constituentCount: constituents.length,
        signature: createSig,
      });
      onNotify(
        `Launched ${cleanName} ($${cleanSymbol}) on Solana Devnet! Share your link to earn 60% creator fees.`,
      );
    } catch (e) {
      setDeployError(formatSolanaTxError(e));
    } finally {
      abortRef.current = null;
      setDeployBusy("");
      submittingRef.current = false;
    }
  }

  function exportRecipeJson() {
    const payload = {
      schema: "ajey-vault-v2-recipe",
      createdAt: new Date().toISOString(),
      name: draft.name,
      ticker: draft.ticker,
      metaTag: draft.metaTag,
      tier: "CreatorStatic",
      rule: draft.rule,
      maxCapPct: draft.maxCapPct,
      defensiveSleeve:
        draft.sleevePct > 0 ? { asset: draft.sleeveAsset, weightPct: draft.sleevePct } : null,
      fees: {
        zapFeeBps: 50,
        zapSplit: "20 bps protocol + 30 bps host (unsplit)",
        basketMintRedeemBps: draft.mintFeeBps,
        streamingAnnualBps: draft.streamingFeeBps,
        creatorBasketSharePct: 60,
        protocolBasketSharePct: 40,
      },
      safety: {
        atomicAccountsNormal: telemetry.atomicNormal.totalAccounts,
        atomicAccountsRebalance: telemetry.atomicRebalance.totalAccounts,
        fitsSingleSolanaTx: telemetry.atomicNormal.fitsAtomicTx,
        effectiveN: telemetry.effectiveCount,
        depthDerivedMaxTvlUsd: telemetry.capacityCapUsd,
        bottleneck: telemetry.bottleneck,
      },
      constituents: draft.items.map((item) => ({
        mint: item.mint,
        symbol: item.symbol,
        standard: item.standard,
        decimals: item.decimals,
        targetWeightPct: Number(((telemetry.weightsByMint[item.mint] ?? 0) * 100).toFixed(4)),
        referencePriceUsd: item.priceUsd,
        baseUnitsPerDollarShare:
          item.priceUsd > 0
            ? Math.round(
                (((telemetry.weightsByMint[item.mint] ?? 0) * 1) / item.priceUsd) *
                  Math.pow(10, item.decimals),
              )
            : 0,
      })),
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${draft.ticker.toLowerCase() || "basket"}-v2-recipe.json`;
    a.click();
    URL.revokeObjectURL(url);
    onNotify("Exported v2 vault recipe JSON.");
  }

  if (draft.items.length === 0) {
    return (
      <div className="lab-workspace">
        <h1>
          <Chrome>Create</Chrome> <Neon className="h1-punch">&amp; backtest index</Neon>
        </h1>
        <div className="lab-empty-hero">
          <p>
            Pick a fun starter meme pack below to customize in 1 click, or bunch surging narratives
            from Discover — then launch your own ticker on-chain and earn 60% of every mint &amp;
            Zap fee.
          </p>
          <div className="starter-quick-pills">
            {STARTER_MEME_INDEXES.map((pack) => (
              <button
                key={pack.id}
                type="button"
                className="preset-chip"
                onClick={() =>
                  pack.id === "cult20"
                    ? void onLoadCult20(false)
                    : void onLoadStarterPack(pack, false)
                }
              >
                <Sparkles size={12} /> {pack.name} (${pack.symbol})
              </button>
            ))}
          </div>
          <div className="lab-empty-actions" style={{ marginTop: "16px" }}>
            <button
              type="button"
              className="meta-btn-primary"
              onClick={() => void onLoadCult20(false)}
            >
              <Sparkles size={15} /> Load CULT20 Flagship
            </button>
            <button type="button" className="meta-btn-secondary" onClick={onBackToDiscover}>
              Spot New Memes on Discover <ArrowRight size={15} />
            </button>
          </div>
        </div>
      </div>
    );
  }

  const parsedAlloc = Number(allocUsd) > 0 ? Number(allocUsd) : 1000;
  const canLaunchOnChain =
    telemetry.meetsMinimumCount &&
    telemetry.meetsMinEffectiveN &&
    telemetry.atomicNormal.fitsAtomicTx &&
    telemetry.rejectedCount === 0 &&
    !deployBusy;

  return (
    <div className="lab-workspace">
      <div className="lab-hero-row">
        <div>
          <h1>
            <Chrome>Create</Chrome> <Neon className="h1-punch">your meme index</Neon>
          </h1>
          <p className="lab-lead">
            Name your basket, tune Capped √MCap weights &amp; your 60/40 creator fee split, check
            the CoinGecko OHLCV backtest, and launch directly on-chain.
          </p>
        </div>
        {telemetry.bottleneck && (
          <HostBubble
            line={
              telemetry.capacityCapUsd < 200_000
                ? {
                    who: "porky",
                    text: `${telemetry.bottleneck.symbol} caps safe vault TVL at ${formatCompactUsd(telemetry.capacityCapUsd)} on a 2% pool-depth budget. Trim thin legs to scale.`,
                  }
                : {
                    who: "django",
                    text: `Eff N = ${telemetry.effectiveCount.toFixed(1)} across ${draft.items.length} memes (${telemetry.atomicNormal.totalAccounts}/64 accts). Ship it and collect 60%.`,
                  }
            }
          />
        )}
      </div>

      {/* QUICK STARTER REMIX STRIP */}
      <div className="starter-remix-bar">
        <span className="lab-muted">Quick-load template:</span>
        {STARTER_MEME_INDEXES.map((pack) => (
          <button
            key={pack.id}
            type="button"
            className={draft.ticker.toUpperCase() === pack.symbol ? "preset-chip active" : "preset-chip"}
            onClick={() =>
              pack.id === "cult20"
                ? void onLoadCult20(false)
                : void onLoadStarterPack(pack, false)
            }
          >
            ${pack.symbol} · {pack.name}
          </button>
        ))}
      </div>

      {/* CELEBRATORY VIRAL SHARE CARD WHEN LAUNCHED */}
      {launchedReceipt && (
        <section className="viral-launch-card" role="status">
          <div className="viral-launch-head">
            <div>
              <span className="verdict-pill admit">
                <Check size={12} /> LIVE ON SOLANA DEVNET · 60% CREATOR FEE ACTIVE
              </span>
              <h2>
                {launchedReceipt.name} (${launchedReceipt.symbol}) Is Live!
              </h2>
              <p className="lab-sub">
                {launchedReceipt.constituentCount} memes bundled into Vault PDA{" "}
                <code>{launchedReceipt.basketPda.slice(0, 8)}…</code> · Tx{" "}
                <a
                  href={`https://explorer.solana.com/tx/${launchedReceipt.signature}?cluster=devnet`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-explorer-link"
                >
                  {launchedReceipt.signature.slice(0, 8)}… <ExternalLink size={11} />
                </a>
              </p>
            </div>
          </div>

          <div className="viral-launch-actions">
            <button
              type="button"
              className="meta-btn-primary"
              onClick={() => onOpenVaults(launchedReceipt.basketPda)}
            >
              <Zap size={14} /> Zap SOL / Trade ${launchedReceipt.symbol}
            </button>
            <button
              type="button"
              className="meta-btn-secondary"
              onClick={() => {
                const link = buildVaultSharePermalink(
                  window.location.origin,
                  launchedReceipt.basketPda,
                );
                void navigator.clipboard.writeText(link);
                setCopiedKind("link");
                onNotify("Copied shareable vault permalink!");
                setTimeout(() => setCopiedKind(null), 2200);
              }}
            >
              {copiedKind === "link" ? <Check size={14} /> : <Copy size={14} />}
              {copiedKind === "link" ? "Link Copied!" : "Copy Share Link"}
            </button>
            <button
              type="button"
              className="meta-btn-secondary"
              onClick={() => {
                const permalink = buildVaultSharePermalink(
                  window.location.origin,
                  launchedReceipt.basketPda,
                );
                window.open(
                  buildVaultXShareUrl({
                    name: launchedReceipt.name,
                    symbol: launchedReceipt.symbol,
                    constituentCount: launchedReceipt.constituentCount,
                    permalink,
                  }),
                  "_blank",
                  "noopener,noreferrer",
                );
              }}
            >
              <Share2 size={14} /> Share on X
            </button>
            <button
              type="button"
              className="meta-btn-secondary"
              onClick={() => {
                const actionUrl = `${window.location.origin}/api/actions/basket/${launchedReceipt.basketPda}`;
                const blinkUrl = `https://dial.to/?action=solana-action:${encodeURIComponent(actionUrl)}&cluster=devnet`;
                void navigator.clipboard.writeText(blinkUrl);
                setCopiedKind("blink");
                onNotify("Copied Solana Blink URL!");
                setTimeout(() => setCopiedKind(null), 2200);
              }}
            >
              {copiedKind === "blink" ? <Check size={14} /> : <Sparkles size={14} />}
              {copiedKind === "blink" ? "Blink Copied!" : "Copy Solana Blink"}
            </button>
            <button
              type="button"
              className="meta-btn-secondary"
              onClick={onOpenLeaderboards}
            >
              <Award size={14} /> View on Leaderboards
            </button>
          </div>
        </section>
      )}

      {deployError && (
        <div className="lab-alert-error" role="alert">
          {deployError}
        </div>
      )}
      {deployBusy && (
        <div className="lab-alert-info busy-with-cancel" role="status">
          <span>{deployBusy}</span>
          <button type="button" className="lab-btn-ghost compact" onClick={cancelDeploy}>
            <X size={13} /> Cancel
          </button>
        </div>
      )}

      <div className="compose-workbench">
        {/* LEFT COLUMN: RECIPE & CREATOR ECONOMICS */}
        <section className="lab-section compose-left" aria-label="Basket recipe configuration">
          <div className="lab-section-bar">
            <h2>1. Name, Weighting &amp; Your 60% Fee Split</h2>
            <button
              type="button"
              className="meta-btn-secondary"
              onClick={handleSpinMemeName}
              title="Roll a fun memeable index name and ticker"
            >
              <Dices size={14} /> Spin Meme Name
            </button>
          </div>

          <div className="compose-fields-row">
            <label className="lab-field">
              <span>Index Name</span>
              <input
                type="text"
                maxLength={32}
                value={draft.name}
                onChange={(e) =>
                  onChangeDraft((d) => ({ ...d, name: e.target.value }))
                }
              />
            </label>
            <label className="lab-field short">
              <span>$Ticker</span>
              <input
                type="text"
                maxLength={8}
                value={draft.ticker}
                onChange={(e) =>
                  onChangeDraft((d) => ({
                    ...d,
                    ticker: e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ""),
                  }))
                }
              />
            </label>
          </div>

          <div className="lab-control-block">
            <span className="lab-label">Asset Allocation Algorithm</span>
            <div className="lab-segmented full" role="group" aria-label="Weighting rule">
              {(
                [
                  ["sqrt_mcap_capped", `Capped √MCap (${draft.maxCapPct}%)`],
                  ["equal", "Equal Weight"],
                  ["mcap", "Market Cap"],
                ] as [WeightingRule, string][]
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  className={draft.rule === key ? "active" : ""}
                  onClick={() => onChangeDraft((d) => ({ ...d, rule: key }))}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="lab-control-block">
            <div className="lab-slider-head">
              <span className="lab-label">Non-Meme Shock-Absorber Sleeve</span>
              <strong>
                {draft.sleevePct}% {draft.sleevePct > 0 ? draft.sleeveAsset : "(100% Pure Meme)"}
              </strong>
            </div>
            <input
              type="range"
              min={0}
              max={40}
              step={5}
              value={draft.sleevePct}
              onChange={(e) =>
                onChangeDraft((d) => ({ ...d, sleevePct: Number(e.target.value) }))
              }
              className="lab-range"
              aria-label="Shock absorber sleeve percentage"
            />
            <div className="lab-segmented" role="group" aria-label="Sleeve asset">
              {(
                [
                  ["GLDx", "GLDx (Gold)"],
                  ["SGOVx", "SGOVx (T-Bills)"],
                  ["SPYx", "SPYx (S&P 500)"],
                  ["SOL", "SOL"],
                ] as [SleeveAsset, string][]
              ).map(([asset, label]) => (
                <button
                  key={asset}
                  type="button"
                  className={draft.sleeveAsset === asset ? "active" : ""}
                  onClick={() =>
                    onChangeDraft((d) => ({
                      ...d,
                      sleeveAsset: asset,
                      sleevePct: d.sleevePct === 0 ? 20 : d.sleevePct,
                    }))
                  }
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="lab-control-block">
            <div className="lab-slider-head">
              <span className="lab-label">Creator Mint/Redeem Fee (60% You / 40% Protocol)</span>
              <strong>{(draft.mintFeeBps / 100).toFixed(2)}% each way</strong>
            </div>
            <input
              type="range"
              min={10}
              max={50}
              step={5}
              value={draft.mintFeeBps}
              onChange={(e) =>
                onChangeDraft((d) => ({ ...d, mintFeeBps: Number(e.target.value) }))
              }
              className="lab-range"
              aria-label="Creator basket fee bps"
            />
            <div className="fee-split-summary">
              <span>
                Zap all-in: <b>{(telemetry.allInUserEntryBps / 100).toFixed(2)}%</b>
              </span>
              <span>
                You earn: <b className="lab-pos">{(telemetry.creatorMintTakeBps / 100).toFixed(2)}%</b>
              </span>
              <span>
                Proto + Host: <b>{(telemetry.protocolMintTakeBps / 100).toFixed(2)}%</b>
              </span>
            </div>
          </div>

          <div className="lab-control-block">
            <div className="lab-slider-head">
              <span className="lab-label">Annual Streaming Fee (Recipe Multiplier k)</span>
              <strong>
                {(draft.streamingFeeBps / 100).toFixed(2)}%/yr → 1yr k ={" "}
                {telemetry.k365Days.k.toFixed(4)}
              </strong>
            </div>
            <input
              type="range"
              min={25}
              max={500}
              step={25}
              value={draft.streamingFeeBps}
              onChange={(e) =>
                onChangeDraft((d) => ({ ...d, streamingFeeBps: Number(e.target.value) }))
              }
              className="lab-range"
              aria-label="Annual streaming fee bps"
            />
          </div>

          {/* CONSTITUENT LIST */}
          <div className="compose-constituents-head">
            <h3>Constituents ({draft.items.length} / 20)</h3>
            <button type="button" className="text-link-btn" onClick={onBackToDiscover}>
              + Add more live coins from Discover
            </button>
          </div>
          <div className="lab-table-wrap compact">
            <table className="lab-table">
              <thead>
                <tr>
                  <th>Asset</th>
                  <th>Std</th>
                  <th className="num">Weight</th>
                  <th className="num">Pool Depth</th>
                  <th>Gate</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {draft.sleevePct > 0 && (
                  <tr className="sleeve-row">
                    <td>
                      <strong>{draft.sleeveAsset}</strong>{" "}
                      <span className="tok-name">Defensive Sleeve</span>
                    </td>
                    <td>
                      <span className="std-pill spl">SPL</span>
                    </td>
                    <td className="num">
                      <strong>{draft.sleevePct.toFixed(1)}%</strong>
                    </td>
                    <td className="num">Institutional</td>
                    <td>
                      <span className="verdict-pill admit">
                        <ShieldCheck size={12} /> SLEEVE
                      </span>
                    </td>
                    <td />
                  </tr>
                )}
                {draft.items.map((item) => {
                  const w = (telemetry.weightsByMint[item.mint] ?? 0) * 100;
                  return (
                    <tr key={item.mint}>
                      <td>
                        <strong>{item.symbol}</strong>{" "}
                        <span className="tok-name">{formatTokenPrice(item.priceUsd)}</span>
                      </td>
                      <td>
                        <span
                          className={
                            item.standard === "token-2022" ? "std-pill t22" : "std-pill spl"
                          }
                        >
                          {item.standard === "token-2022" ? "T22" : "SPL"}
                        </span>
                      </td>
                      <td className="num">{w.toFixed(2)}%</td>
                      <td className="num">{formatCompactUsd(item.liquidityUsd)}</td>
                      <td>
                        <span className={`verdict-pill ${item.verdict.toLowerCase()}`}>
                          {item.verdict}
                        </span>
                      </td>
                      <td className="num">
                        <button
                          type="button"
                          className="row-del-btn"
                          onClick={() =>
                            onChangeDraft((d) => ({
                              ...d,
                              items: d.items.filter((x) => x.mint !== item.mint),
                            }))
                          }
                          aria-label={`Remove ${item.symbol}`}
                        >
                          <Trash2 size={13} />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>

        {/* RIGHT COLUMN: SAFETY TELEMETRY + REAL OHLCV BACKTEST + DIRECT LAUNCH */}
        <section
          className={xray ? "lab-section compose-right xray-outline" : "lab-section compose-right"}
          aria-label="Safety telemetry and historical backtest"
        >
          <div className="safety-strip">
            <div className="safety-kpi">
              <span>64-Account Atomic Mint</span>
              <strong className={telemetry.atomicNormal.fitsAtomicTx ? "lab-pos" : "lab-neg"}>
                {telemetry.atomicNormal.totalAccounts} / 64 accts
              </strong>
              <small>
                {telemetry.splCount} SPL · {telemetry.token2022Count} T22 (v0+ALT ready)
              </small>
            </div>
            <div className="safety-kpi">
              <span>Effective N</span>
              <strong className={telemetry.meetsMinEffectiveN ? "lab-pos" : "lab-warn"}>
                {telemetry.effectiveCount.toFixed(2)}
              </strong>
              <small>
                {telemetry.meetsMinimumCount && telemetry.meetsMinEffectiveN
                  ? "Passes ≥5 coins & Eff N ≥ 4"
                  : `Need ≥${MIN_BASKET_CONSTITUENTS} coins & Eff N ≥ 4`}
              </small>
            </div>
            <div className="safety-kpi">
              <span>2% Pool-Depth Max TVL</span>
              <strong>{formatCompactUsd(telemetry.capacityCapUsd)}</strong>
              <small>
                {telemetry.bottleneck
                  ? `Capped by ${telemetry.bottleneck.symbol}`
                  : "No liquidity bottleneck"}
              </small>
            </div>
          </div>

          <div className="lab-section-bar">
            <div>
              <h2>2. CoinGecko Pool OHLCV Backtest</h2>
              <p className="lab-sub">
                Fixed physical units from inception, net of daily k-multiplier decay, vs.
                single-coin median.
              </p>
            </div>
            <div className="lab-segmented" role="group" aria-label="Backtest window">
              {([30, 90, 180] as const).map((h) => (
                <button
                  key={h}
                  type="button"
                  className={days === h ? "active" : ""}
                  onClick={() => setDays(h)}
                >
                  {h}D
                </button>
              ))}
              <button
                type="button"
                className="meta-btn-secondary run-backtest-btn"
                onClick={() => void runBacktest(days)}
                disabled={btLoading}
              >
                <Play size={13} /> {btLoading ? "Running…" : "Run Backtest"}
              </button>
            </div>
          </div>

          <ApiXrayInspector
            active={xray}
            traces={btTraces}
            label="Historical Backtester (/pools/{pool}/ohlcv/day)"
          />

          {btError ? (
            <div className="lab-error" role="alert">
              <span>{btError}</span>
              <button type="button" onClick={() => void runBacktest(days)}>
                Retry
              </button>
            </div>
          ) : btLoading ? (
            <div className="bt-skeleton" aria-busy="true" />
          ) : btSummary ? (
            <>
              <BacktestChart summary={btSummary} />
              <div className="bt-metrics-grid">
                <div>
                  <span>Basket Net Return ({btSummary.daysObserved}d)</span>
                  <strong className={btSummary.basketReturnPct >= 0 ? "lab-pos" : "lab-neg"}>
                    {btSummary.basketReturnPct >= 0 ? "+" : ""}
                    {btSummary.basketReturnPct.toFixed(1)}%
                  </strong>
                </div>
                <div>
                  <span>Single-Coin Median</span>
                  <strong
                    className={btSummary.singleCoinMedianReturnPct >= 0 ? "lab-pos" : "lab-neg"}
                  >
                    {btSummary.singleCoinMedianReturnPct >= 0 ? "+" : ""}
                    {btSummary.singleCoinMedianReturnPct.toFixed(1)}%
                  </strong>
                </div>
                <div>
                  <span>Vol Reduction vs Single</span>
                  <strong className="lab-pos">
                    {btSummary.volReductionPct >= 0 ? "−" : "+"}
                    {Math.abs(btSummary.volReductionPct).toFixed(1)}%
                  </strong>
                </div>
                <div>
                  <span>Basket Ann. Vol</span>
                  <strong>{btSummary.annualizedVolPct.toFixed(1)}%</strong>
                </div>
                <div>
                  <span>Basket Max Drawdown</span>
                  <strong className="lab-neg">−{btSummary.maxDrawdownPct.toFixed(1)}%</strong>
                </div>
                <div>
                  <span>Single Median Drawdown</span>
                  <strong className="lab-neg">
                    −{btSummary.singleCoinMedianMaxDrawdownPct.toFixed(1)}%
                  </strong>
                </div>
              </div>
            </>
          ) : (
            <div className="lab-empty">
              <p>Add at least 2 liquid Solana tokens to run a multi-asset pool OHLCV backtest.</p>
            </div>
          )}

          {(!telemetry.meetsMinimumCount ||
            !telemetry.meetsMinEffectiveN ||
            !telemetry.atomicNormal.fitsAtomicTx ||
            telemetry.rejectedCount > 0) && (
            <div className="compose-gate-warning" role="status">
              <AlertTriangle size={15} />
              <span>
                On-chain vault launch requires 5–20 tokens, Effective N ≥ 4.0, ≤64 transaction
                accounts, and 0 active mint/freeze authorities.
              </span>
            </div>
          )}

          <div className="compose-cta-bar">
            <button
              type="button"
              className="meta-btn-primary"
              onClick={() => void handleLaunchCustomVaultOnChain()}
              disabled={!canLaunchOnChain}
            >
              <Sparkles size={15} />{" "}
              {address
                ? `Launch $${draft.ticker || "INDEX"} On-Chain (Earn 60% Fees)`
                : `Connect Wallet to Launch $${draft.ticker || "INDEX"}`}
            </button>
            <button
              type="button"
              className="meta-btn-secondary"
              onClick={() => onOpenVaults()}
            >
              Trade Existing Vaults <ArrowRight size={14} />
            </button>
            <button
              type="button"
              className="meta-btn-secondary"
              onClick={() => setShowLegQuotes((v) => !v)}
            >
              {showLegQuotes ? "Hide Jupiter Legs" : "Jupiter Swap Legs"}
            </button>
            <button type="button" className="meta-btn-secondary" onClick={exportRecipeJson}>
              <Download size={14} /> Recipe JSON
            </button>
          </div>

          {showLegQuotes && (
            <div className="leg-preview-box">
              <div className="leg-preview-head">
                <span>Non-Custodial Leg Allocation Preview (USDC → Constituent on Jupiter)</span>
                <label className="leg-alloc-input">
                  <span>Order $</span>
                  <input
                    type="number"
                    min={10}
                    max={100000}
                    value={allocUsd}
                    onChange={(e) => setAllocUsd(e.target.value)}
                  />
                </label>
              </div>
              <div className="leg-grid">
                {draft.items.map((item) => {
                  const weight = telemetry.weightsByMint[item.mint] ?? 0;
                  const legDollars = parsedAlloc * weight;
                  return (
                    <a
                      key={item.mint}
                      href={`https://jup.ag/swap/USDC-${item.mint}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="leg-pill"
                    >
                      <strong>{item.symbol}</strong>
                      <span>${legDollars.toFixed(2)}</span>
                      <ExternalLink size={12} />
                    </a>
                  );
                })}
              </div>
            </div>
          )}

          <CoinGeckoAttribution mode="both" />
        </section>
      </div>
    </div>
  );
}
