"use client";
import { ExternalLink, Eye } from "lucide-react";

export type XrayTraceItem = {
  endpoint: string;
  params?: Record<string, string | number | boolean | undefined>;
  source: "coingecko" | "geckoterminal";
  plan: "All" | "Analyst+";
  cached: boolean;
  fetchedAt: string;
  status: number;
};

export function CoinGeckoAttribution({
  mode = "both",
  compact = false,
}: {
  mode?: "coingecko" | "geckoterminal" | "both";
  compact?: boolean;
}) {
  return (
    <div className={compact ? "cg-attr cg-attr-compact" : "cg-attr"} aria-label="Data attribution">
      {(mode === "coingecko" || mode === "both") && (
        <a
          href="https://www.coingecko.com/en/api?utm_source=ajeymarkets&utm_medium=referral"
          target="_blank"
          rel="noopener noreferrer"
          className="cg-attr-link"
        >
          <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true">
            <circle cx="12" cy="12" r="10" fill="#4BCC00" fillOpacity="0.2" stroke="#4BCC00" strokeWidth="1.6" />
            <circle cx="9.5" cy="10" r="1.5" fill="#4BCC00" />
            <path d="M8 14.5c1.3 1.4 3.2 2 5.4 1.5 1.4-.3 2.5-1.1 3.1-2.2" stroke="#4BCC00" strokeWidth="1.6" strokeLinecap="round" fill="none" />
          </svg>
          <span>Data provided by CoinGecko</span>
          <ExternalLink size={12} />
        </a>
      )}
      {(mode === "geckoterminal" || mode === "both") && (
        <a
          href="https://www.geckoterminal.com?utm_source=ajeymarkets&utm_medium=referral"
          target="_blank"
          rel="noopener noreferrer"
          className="cg-attr-link"
        >
          <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true">
            <rect x="3" y="4" width="18" height="16" rx="4" fill="#00e5ff" fillOpacity="0.14" stroke="#00e5ff" strokeWidth="1.6" />
            <path d="M7.5 10l2.8 2.5-2.8 2.5M12.5 15h4" stroke="#00e5ff" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" fill="none" />
          </svg>
          <span>On-chain data provided by GeckoTerminal</span>
          <ExternalLink size={12} />
        </a>
      )}
      <span className="cg-attr-computed">
        Risk, heat &amp; basket math computed by AjeyMarkets
      </span>
    </div>
  );
}

export function ApiXrayInspector({
  active,
  traces,
  label,
}: {
  active: boolean;
  traces: XrayTraceItem[];
  label: string;
}) {
  if (!active) return null;
  return (
    <div className="xray-panel" role="region" aria-label={`API X-Ray for ${label}`}>
      <div className="xray-head">
        <span className="xray-title">
          <Eye size={14} /> API X-Ray · {label}
        </span>
        <span className="xray-count">{traces.length} upstream call{traces.length === 1 ? "" : "s"}</span>
      </div>
      {traces.length === 0 ? (
        <p className="xray-empty">Computed locally by AjeyMarkets or awaiting first query.</p>
      ) : (
        <div className="xray-table-wrap">
          <table className="xray-table">
            <thead>
              <tr>
                <th>Endpoint</th>
                <th>Source</th>
                <th>Tier</th>
                <th>Cache</th>
                <th>HTTP</th>
              </tr>
            </thead>
            <tbody>
              {traces.map((t, i) => {
                const qs = t.params
                  ? Object.entries(t.params)
                      .filter(([, v]) => v !== undefined)
                      .map(([k, v]) => `${k}=${v}`)
                      .join("&")
                  : "";
                return (
                  <tr key={`${t.endpoint}-${i}`}>
                    <td className="xray-mono">
                      {t.endpoint}
                      {qs ? <small>?{qs}</small> : null}
                    </td>
                    <td>{t.source === "geckoterminal" ? "GeckoTerminal" : "CoinGecko"}</td>
                    <td>
                      <span className={t.plan === "Analyst+" ? "xray-tier analyst" : "xray-tier"}>
                        {t.plan}
                      </span>
                    </td>
                    <td>{t.cached ? "HIT" : "LIVE"}</td>
                    <td>{t.status}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
