"use client";

import dynamic from "next/dynamic";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { ArrowRight, ArrowUpRight, RefreshCw } from "lucide-react";
import { useAppShell } from "@/components/app/app-shell";
import MarketTerminal from "@/components/market-terminal";
import { HostState } from "@/components/app/hosts";
import { indexes } from "@/lib/index-engine";

const Lending = dynamic(() => import("@/components/lending"), {
  loading: () => <div className="market-loading">Loading paper lending…</div>,
});

const Onchain = dynamic(() => import("@/components/onchain"), {
  loading: () => <div className="market-loading">Loading legacy v1 prototype…</div>,
});

type Pool = {
  address: string;
  name: string;
  tvl: number;
  volume: number;
  fee: number;
};

type SandboxTab = "markets" | "meteora" | "lending" | "v1";

const compact = (v: number) =>
  new Intl.NumberFormat("en-US", {
    notation: "compact",
    maximumFractionDigits: 1,
  }).format(v);

function SandboxContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const rawTab = searchParams.get("tab");
  const tab: SandboxTab =
    rawTab === "meteora" || rawTab === "lending" || rawTab === "v1" ? rawTab : "markets";

  const {
    address,
    openWalletModal,
    signTransaction,
    positions,
    setPositions,
    lending,
    setLending,
    notify,
  } = useAppShell();

  const [pools, setPools] = useState<Pool[]>([]);
  const [poolState, setPoolState] = useState<"idle" | "loading" | "ready" | "error">("idle");
  const [poolError, setPoolError] = useState("");
  const [poolPage, setPoolPage] = useState(1);
  const [poolTotal, setPoolTotal] = useState(0);
  const [poolTime, setPoolTime] = useState("");

  async function fetchPools(p = poolPage) {
    setPoolState("loading");
    setPoolError("");
    try {
      const res = await fetch(`/api/pools?page=${p}`);
      const data = (await res.json()) as {
        error?: string;
        pools: Pool[];
        total: number;
        fetchedAt: string;
      };
      if (!res.ok) throw new Error(data.error || "Meteora is temporarily unavailable.");
      setPools(data.pools);
      setPoolTotal(data.total);
      setPoolTime(data.fetchedAt);
      setPoolPage(p);
      setPoolState("ready");
    } catch (e) {
      setPoolState("error");
      setPoolError((e as Error).message);
    }
  }

  useEffect(() => {
    if (tab === "meteora" && poolState === "idle") {
      const t = setTimeout(() => void fetchPools(1), 0);
      return () => clearTimeout(t);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab]);

  const setTab = (next: SandboxTab) =>
    router.replace(next === "markets" ? "/app/sandbox" : `/app/sandbox?tab=${next}`, {
      scroll: false,
    });

  return (
    <div className="vaults-desk-wrap">
      <div className="paper-sandbox-bar" role="navigation" aria-label="Sandbox tools">
        <span className="paper-sandbox-tag">SANDBOX &amp; REFERENCE TOOLS</span>
        <div className="paper-sandbox-links">
          {(
            [
              ["markets", "Reference Indexes"],
              ["meteora", "Meteora DLMM Pools"],
              ["lending", "Paper Lending"],
              ["v1", "Legacy v1 Prototype"],
            ] as [SandboxTab, string][]
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              className={tab === id ? "active" : ""}
              onClick={() => setTab(id)}
            >
              {label}
            </button>
          ))}
        </div>
        <button
          type="button"
          className="paper-exit-btn"
          onClick={() => router.push("/app/discover")}
        >
          Back to Live Markets <ArrowRight size={14} />
        </button>
      </div>

      {tab === "markets" && (
        <MarketTerminal
          onChain={() => router.push("/app/vaults")}
          onPools={() => setTab("meteora")}
        />
      )}

      {tab === "lending" && (
        <Lending
          state={lending}
          positions={positions}
          onExplore={() => {
            const nowIso = new Date().toISOString();
            setPositions((prev) => [
              ...prev,
              ...indexes.map((ix, idx) => ({
                id: `paper-${Date.now()}-${idx}`,
                indexId: ix.id,
                name: ix.name,
                amount: 100_000, // $1,000.00 in cents -> 1,000.00 simulated receipts
                date: nowIso,
                holdings: ix.holdings,
              })),
            ]);
            notify("Minted 1,000 simulated paper receipts per index — ready to supply as collateral.");
          }}
          onUpdate={setLending}
        />
      )}

      {tab === "v1" && (
        <Onchain
          address={address}
          connect={openWalletModal}
          sign={signTransaction}
        />
      )}

      {tab === "meteora" && (
        <section className="workspace-section">
          <div className="section-heading">
            <h1>Meteora DLMM Pools</h1>
            <button
              type="button"
              className="secondary"
              disabled={poolState === "loading"}
              onClick={() => void fetchPools()}
            >
              <RefreshCw
                size={15}
                className={poolState === "loading" ? "spin" : ""}
              />{" "}
              Refresh pools
            </button>
          </div>
          <p className="workspace-intro">
            Live Solana DLMM pools from Meteora&apos;s public API.
          </p>
          <div className="live-caption">
            <span className="live-dot" />
            {poolState === "ready"
              ? `${poolTotal.toLocaleString()} pools · retrieved ${new Date(poolTime).toLocaleTimeString()}`
              : "Meteora DLMM · mainnet data"}
          </div>
          {poolState === "loading" && (
            <HostState state="loading" title="Finding liquidity across Solana…" />
          )}
          {poolState === "error" && (
            <HostState state="error" title="Pool data is taking a break.">
              <p className="error">{poolError}</p>
              <button type="button" className="secondary" onClick={() => void fetchPools()}>
                Try again
              </button>
            </HostState>
          )}
          {poolState === "ready" && (
            <>
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Pool</th>
                      <th>Liquidity</th>
                      <th>24h volume</th>
                      <th>Base fee</th>
                      <th />
                    </tr>
                  </thead>
                  <tbody>
                    {pools.map((p) => (
                      <tr key={p.address}>
                        <td>
                          <b>{p.name}</b>
                          <small>
                            {p.address.slice(0, 6)}…{p.address.slice(-6)}
                          </small>
                        </td>
                        <td>${compact(p.tvl)}</td>
                        <td>${compact(p.volume)}</td>
                        <td>{p.fee.toFixed(2)}%</td>
                        <td>
                          <a
                            href={`https://app.meteora.ag/dlmm/${p.address}`}
                            target="_blank"
                            rel="noreferrer"
                            aria-label={`Open ${p.name} on Meteora`}
                          >
                            <ArrowUpRight size={18} />
                          </a>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="pagination">
                <button
                  type="button"
                  disabled={poolPage === 1}
                  onClick={() => void fetchPools(poolPage - 1)}
                >
                  Previous
                </button>
                <span>Page {poolPage}</span>
                <button
                  type="button"
                  disabled={poolPage * 10 >= poolTotal}
                  onClick={() => void fetchPools(poolPage + 1)}
                >
                  Next
                </button>
              </div>
            </>
          )}
        </section>
      )}
    </div>
  );
}

export default function SandboxPage() {
  return (
    <Suspense fallback={<div className="market-loading">Loading Sandbox…</div>}>
      <SandboxContent />
    </Suspense>
  );
}
