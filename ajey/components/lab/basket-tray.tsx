"use client";
import {
  AlertTriangle,
  ArrowRight,
  Layers,
  ShieldCheck,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import {
  computeDraftTelemetry,
  formatCompactUsd,
  MAX_BASKET_CONSTITUENTS,
  MIN_BASKET_CONSTITUENTS,
  type BasketDraft,
} from "./basket-state";

type Props = {
  draft: BasketDraft;
  onRemoveMint: (mint: string) => void;
  onClear: () => void;
  onLoadCult20: () => void;
  loadingCult20?: boolean;
  onOpenComposer: () => void;
};

export default function BasketTray({
  draft,
  onRemoveMint,
  onClear,
  onLoadCult20,
  loadingCult20 = false,
  onOpenComposer,
}: Props) {
  const telemetry = computeDraftTelemetry(draft);
  const count = draft.items.length;
  const acctPct = Math.min(100, (telemetry.atomicNormal.totalAccounts / 64) * 100);
  const effPct = Math.min(100, (telemetry.effectiveCount / 20) * 100);

  return (
    <aside className="basket-tray" aria-label="Active basket builder tray">
      <div className="tray-header">
        <div>
          <h2 className="tray-title">
            <Layers size={16} /> {draft.name}
          </h2>
          <p className="tray-sub">
            {count} / {MAX_BASKET_CONSTITUENTS} constituents ·{" "}
            {draft.rule === "sqrt_mcap_capped"
              ? `Capped √MCap (${draft.maxCapPct}%)`
              : draft.rule === "equal"
                ? "Equal weight"
                : "Market cap"}
          </p>
        </div>
        {count > 0 && (
          <button
            type="button"
            className="tray-icon-btn"
            onClick={onClear}
            title="Clear basket"
            aria-label="Clear basket"
          >
            <Trash2 size={15} />
          </button>
        )}
      </div>

      {count === 0 ? (
        <div className="tray-empty">
          <p>
            Pick a surging meta card to auto-bunch a Solana index in one click, or add
            individual breakout runners from the table.
          </p>
          <button
            type="button"
            className="tray-preset-btn"
            onClick={onLoadCult20}
            disabled={loadingCult20}
          >
            <Sparkles size={15} />
            {loadingCult20 ? "Loading CULT20…" : "Load CULT20 Flagship (20 coins)"}
          </button>
        </div>
      ) : (
        <>
          <div className="tray-meters">
            <div className="tray-meter">
              <div className="tray-meter-row">
                <span>Solana 64-Acct Tx Budget</span>
                <strong className={telemetry.atomicNormal.fitsAtomicTx ? "ok" : "warn"}>
                  {telemetry.atomicNormal.totalAccounts} / 64
                </strong>
              </div>
              <div className="tray-bar">
                <span
                  style={{ width: `${acctPct}%` }}
                  className={
                    !telemetry.atomicNormal.fitsAtomicTx
                      ? "danger"
                      : telemetry.atomicNormal.totalAccounts > 58
                        ? "caution"
                        : "good"
                  }
                />
              </div>
              <small>
                {telemetry.splCount} SPL · {telemetry.token2022Count} Token-2022 ·{" "}
                {telemetry.atomicNormal.fitsAtomicTx
                  ? "1-tx atomic mint"
                  : "Exceeds single-tx limit"}
              </small>
            </div>

            <div className="tray-meter">
              <div className="tray-meter-row">
                <span>Effective N Diversification</span>
                <strong className={telemetry.meetsMinEffectiveN ? "ok" : "warn"}>
                  {telemetry.effectiveCount.toFixed(1)}
                </strong>
              </div>
              <div className="tray-bar">
                <span
                  style={{ width: `${effPct}%` }}
                  className={telemetry.meetsMinEffectiveN ? "good" : "caution"}
                />
              </div>
              <small>
                {telemetry.meetsMinimumCount && telemetry.meetsMinEffectiveN
                  ? "Meets Compose floor (≥5 names, Eff N ≥ 4)"
                  : `Need ≥${MIN_BASKET_CONSTITUENTS} coins & Eff N ≥ 4.0`}
              </small>
            </div>

            <div className="tray-capacity-box">
              <div>
                <span>2% Pool-Depth Max TVL</span>
                <strong>{formatCompactUsd(telemetry.capacityCapUsd)}</strong>
              </div>
              {telemetry.bottleneck && (
                <small>
                  Bottleneck: <b>{telemetry.bottleneck.symbol}</b> (
                  {formatCompactUsd(telemetry.bottleneck.impliedCapUsd)})
                </small>
              )}
            </div>
          </div>

          <div className="tray-chips" role="list" aria-label="Selected basket tokens">
            {draft.items.map((item) => {
              const w = (telemetry.weightsByMint[item.mint] ?? 0) * 100;
              return (
                <div className="tray-chip" role="listitem" key={item.mint}>
                  <span className="tray-chip-sym">{item.symbol}</span>
                  <span className="tray-chip-wt">{w.toFixed(1)}%</span>
                  {item.standard === "token-2022" && (
                    <span className="tray-chip-std" title="Token-2022">
                      T22
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => onRemoveMint(item.mint)}
                    aria-label={`Remove ${item.symbol}`}
                  >
                    <X size={13} />
                  </button>
                </div>
              );
            })}
          </div>

          <div className="tray-status-line">
            {telemetry.rejectedCount > 0 ? (
              <span className="tray-flag danger">
                <AlertTriangle size={14} /> {telemetry.rejectedCount} token(s) failed authority
                check
              </span>
            ) : (
              <span className="tray-flag good">
                <ShieldCheck size={14} /> Zero active mint/freeze authorities
              </span>
            )}
          </div>

          <button type="button" className="tray-cta" onClick={onOpenComposer}>
            Configure &amp; Backtest ({count}) <ArrowRight size={16} />
          </button>
        </>
      )}
    </aside>
  );
}
