"use client";
import { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  ExternalLink,
  Search,
  ShieldCheck,
  Sparkles,
  Wallet,
} from "lucide-react";
import { HostBubble } from "@/components/app/hosts";
import { Chrome, Neon } from "@/components/landing/ui";
import {
  ApiXrayInspector,
  CoinGeckoAttribution,
  type XrayTraceItem,
} from "./attribution";
import { formatCompactUsd, formatTokenPrice } from "./basket-state";

type AuditPayload = {
  wallet: string;
  overview: {
    totalValueUsd: number;
    totalHoldingsCount: number;
    memeExposureUsd: number;
    memeSharePct: number;
    thinLiquidityUsd: number;
    walletEffectiveN: number;
    memeEffectiveN: number;
    cult20TargetEffectiveN: number;
    topHoldingSharePct: number;
    authorityRedFlags: number;
    unvaluedLookalikes: number;
  };
  pnlSummary: {
    totalRealizedPnlUsd: number;
    totalUnrealizedPnlUsd: number;
    trackedTokensCount: number;
    winners: number;
    losers: number;
    winRatePct: number;
    grossTradedVolumeUsd: number;
    estimatedChurnFrictionUsd: number;
  };
  holdings: Array<{
    mint: string;
    symbol: string;
    name: string;
    balance: number;
    priceUsd: number | null;
    valueUsd: number | null;
    change24hPct: number | null;
    reserveUsd: number;
    isBaseReserve: boolean;
    mintAuthorityActive: boolean | null;
    freezeAuthorityActive: boolean | null;
    thinLiquidity: boolean;
    unvaluedToken: boolean;
  }>;
  tokenStats: Array<{
    mint: string;
    symbol: string;
    name: string;
    realizedPnlUsd: number;
    unrealizedPnlUsd: number;
    netPnlUsd: number;
    totalBuyUsd: number;
    totalSellUsd: number;
    tradeCount: number;
  }>;
  _xray?: XrayTraceItem[];
};

const PRESET_WALLETS = [
  {
    label: "Conviction Meme Trader",
    address: "GV6UUmNxz2RpKxmNAPadYKb7uQpszwqQAu3qLJxVdC52",
  },
  {
    label: "Active Trench Trader",
    address: "3H9LVHarjBoZ2YPEsgFbVD1zuERCGwfp4AeyHoHsFSEC",
  },
  {
    label: "High-Turnover Whale",
    address: "4GQeEya6ZTwvXre4Br6ZfDyfe2WQMkcDz2QbkJZazVqS",
  },
] as const;

type Props = {
  connectedAddress: string;
  xray: boolean;
  onConnectWallet: () => void;
  onDeriskIntoCult20: () => void;
};

export default function WalletAudit({
  connectedAddress,
  xray,
  onConnectWallet,
  onDeriskIntoCult20,
}: Props) {
  const [inputAddress, setInputAddress] = useState<string>(
    connectedAddress || PRESET_WALLETS[0].address,
  );
  const [data, setData] = useState<AuditPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const runAudit = useCallback(async (addr: string) => {
    const clean = addr.trim();
    if (!clean) return;
    setLoading(true);
    setError("");
    try {
      const res = await fetch(`/api/cg/wallet-audit?address=${encodeURIComponent(clean)}`);
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Unable to audit wallet.");
      setData(json);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to audit wallet.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const t = setTimeout(
      () => void runAudit(connectedAddress || PRESET_WALLETS[0].address),
      0,
    );
    return () => clearTimeout(t);
  }, [connectedAddress, runAudit]);

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    void runAudit(inputAddress);
  }

  return (
    <div className="lab-workspace">
      <div className="lab-hero-row">
        <div>
          <h1>
            <Chrome>Wallet</Chrome> <Neon className="h1-punch">risk audit</Neon>
          </h1>
          <p className="lab-lead">
            Inspect any Solana wallet&apos;s effective diversification, active authority exposure,
            and lifetime meme win rate against holding a 20-name risk-capped basket.
          </p>
        </div>
        {data && (
          <HostBubble
            line={
              data.overview.walletEffectiveN < 5
                ? {
                    who: "porky",
                    text: `Effective N is ${data.overview.walletEffectiveN.toFixed(2)} — ${data.overview.topHoldingSharePct.toFixed(0)}% rides on one position. CULT20 spreads that to Eff N 16.18.`,
                  }
                : {
                    who: "django",
                    text: `${data.pnlSummary.winRatePct.toFixed(0)}% win rate across ${data.pnlSummary.trackedTokensCount} tokens, with ${formatCompactUsd(data.pnlSummary.estimatedChurnFrictionUsd)} burned in swap churn.`,
                  }
            }
          />
        )}
      </div>

      <section className={xray ? "lab-section xray-outline" : "lab-section"} aria-label="Wallet selector and audit metrics">
        <div className="wallet-bar-row">
          <form className="lab-search-form grow" onSubmit={handleSubmit}>
            <div className="lab-search-box grow">
              <Search size={15} />
              <input
                type="text"
                value={inputAddress}
                onChange={(e) => setInputAddress(e.target.value)}
                placeholder="Paste any Solana wallet address…"
                aria-label="Solana wallet address"
              />
            </div>
            <button type="submit" className="meta-btn-primary" disabled={loading}>
              {loading ? "Auditing…" : "Audit Wallet"}
            </button>
          </form>

          <div className="wallet-presets">
            {connectedAddress ? (
              <button
                type="button"
                className="meta-btn-secondary"
                onClick={() => {
                  setInputAddress(connectedAddress);
                  void runAudit(connectedAddress);
                }}
              >
                <Wallet size={14} /> My Wallet ({connectedAddress.slice(0, 4)}…)
              </button>
            ) : (
              <button type="button" className="meta-btn-secondary" onClick={onConnectWallet}>
                <Wallet size={14} /> Connect Wallet
              </button>
            )}
            {PRESET_WALLETS.map((preset) => (
              <button
                key={preset.address}
                type="button"
                className={
                  data?.wallet === preset.address
                    ? "preset-chip active"
                    : "preset-chip"
                }
                onClick={() => {
                  setInputAddress(preset.address);
                  void runAudit(preset.address);
                }}
              >
                {preset.label}
              </button>
            ))}
          </div>
        </div>

        <ApiXrayInspector
          active={xray}
          traces={data?._xray ?? []}
          label="Wallet Risk Audit (/onchain/wallets/{addr}/balances & /pnl)"
        />

        {error ? (
          <div className="lab-error" role="alert">
            <span>{error}</span>
            <button type="button" onClick={() => void runAudit(inputAddress)}>
              Retry
            </button>
          </div>
        ) : loading ? (
          <div className="lab-table-skeleton" aria-busy="true">
            {Array.from({ length: 5 }).map((_, i) => (
              <div className="skeleton-row" key={i} />
            ))}
          </div>
        ) : data ? (
          <>
            <div className="audit-kpi-grid">
              <div className="safety-kpi">
                <span>Portfolio Value</span>
                <strong>{formatCompactUsd(data.overview.totalValueUsd)}</strong>
                <small>{data.overview.totalHoldingsCount} total Solana token accounts</small>
              </div>
              <div className="safety-kpi">
                <span>Wallet Effective N vs CULT20</span>
                <strong className={data.overview.walletEffectiveN >= 8 ? "lab-pos" : "lab-warn"}>
                  {data.overview.walletEffectiveN.toFixed(2)} vs 16.18
                </strong>
                <small>Top single holding: {data.overview.topHoldingSharePct.toFixed(1)}%</small>
              </div>
              <div className="safety-kpi">
                <span>Lifetime Token Win Rate</span>
                <strong>
                  {data.pnlSummary.winRatePct.toFixed(1)}% ({data.pnlSummary.winners}W /{" "}
                  {data.pnlSummary.losers}L)
                </strong>
                <small>
                  Realized PnL: {formatCompactUsd(data.pnlSummary.totalRealizedPnlUsd)}
                </small>
              </div>
              <div className="safety-kpi">
                <span>Est. Single-Coin Churn Friction</span>
                <strong className="lab-neg">
                  {formatCompactUsd(data.pnlSummary.estimatedChurnFrictionUsd)}
                </strong>
                <small>
                  On {formatCompactUsd(data.pnlSummary.grossTradedVolumeUsd)} gross DEX volume
                </small>
              </div>
            </div>

            <div className="audit-cta-strip">
              <div>
                <strong>
                  {data.overview.authorityRedFlags > 0
                    ? `${data.overview.authorityRedFlags} holding(s) carry active mint or freeze authorities.`
                    : `Non-reserve meme exposure: ${formatCompactUsd(data.overview.memeExposureUsd)} (${data.overview.memeSharePct}%).`}
                </strong>
                <span>
                  {" "}
                  Thin-pool (&lt;$25k) exposure:{" "}
                  {formatCompactUsd(data.overview.thinLiquidityUsd)}.
                </span>
              </div>
              <button type="button" className="meta-btn-primary" onClick={onDeriskIntoCult20}>
                <Sparkles size={14} /> Derisk Into CULT20 Basket <ArrowRight size={15} />
              </button>
            </div>

            <div className="audit-tables-grid">
              <div>
                <h3 className="audit-subhead">Top Live Holdings &amp; Safety</h3>
                <div className="lab-table-wrap compact">
                  <table className="lab-table">
                    <thead>
                      <tr>
                        <th>Token</th>
                        <th className="num">Value</th>
                        <th className="num">Pool Depth</th>
                        <th>Safety</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.holdings.slice(0, 12).map((h) => (
                        <tr key={h.mint}>
                          <td>
                            <strong>{h.symbol}</strong>{" "}
                            <span className="tok-name">{formatTokenPrice(h.priceUsd)}</span>
                          </td>
                          <td className="num">{formatCompactUsd(h.valueUsd)}</td>
                          <td className="num">{formatCompactUsd(h.reserveUsd)}</td>
                          <td>
                            {h.mintAuthorityActive || h.freezeAuthorityActive ? (
                              <span className="verdict-pill reject">
                                <AlertTriangle size={12} /> AUTH LIVE
                              </span>
                            ) : h.thinLiquidity ? (
                              <span className="verdict-pill watch">THIN POOL</span>
                            ) : (
                              <span className="verdict-pill admit">
                                <ShieldCheck size={12} /> CLEAN
                              </span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              <div>
                <h3 className="audit-subhead">Historical Token PnL Breakdown</h3>
                <div className="lab-table-wrap compact">
                  <table className="lab-table">
                    <thead>
                      <tr>
                        <th>Token</th>
                        <th className="num">Trades</th>
                        <th className="num">Volume</th>
                        <th className="num">Net PnL</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.tokenStats.slice(0, 12).map((t) => (
                        <tr key={`${t.mint}-${t.symbol}`}>
                          <td>
                            <div className="tok-sym-row">
                              <strong>{t.symbol}</strong>
                              {t.mint && (
                                <a
                                  href={`https://www.geckoterminal.com/solana/tokens/${t.mint}?utm_source=ajeymarkets&utm_medium=referral`}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="tok-ext"
                                  aria-label={`View ${t.symbol} on GeckoTerminal`}
                                >
                                  <ExternalLink size={12} />
                                </a>
                              )}
                            </div>
                          </td>
                          <td className="num">{t.tradeCount.toLocaleString()}</td>
                          <td className="num">
                            {formatCompactUsd(t.totalBuyUsd + t.totalSellUsd)}
                          </td>
                          <td
                            className={
                              t.netPnlUsd >= 0 ? "num lab-pos" : "num lab-neg"
                            }
                          >
                            {t.netPnlUsd >= 0 ? "+" : ""}
                            {formatCompactUsd(t.netPnlUsd)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </>
        ) : null}

        <CoinGeckoAttribution mode="geckoterminal" />
      </section>
    </div>
  );
}
