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
  const needMore = Math.max(0, MIN_BASKET_CONSTITUENTS - count);

  return (
    <aside className="basket-tray" aria-label="Active basket builder tray">
      <div className="tray-header">
        <div>
          <h2 className="tray-title">
            <Layers size={16} /> Your Basket ({count}/{MAX_BASKET_CONSTITUENTS})
          </h2>
          <p className="tray-sub">{draft.name}</p>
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
            Tap <b>1-Click Bunch</b> on any surging narrative, add coins from the list, or spin
            the Meme Roulette Wheel in Create.
          </p>
          <button
            type="button"
            className="tray-cta"
            onClick={onOpenComposer}
          >
            <Sparkles size={15} /> Open Meme Spin Wheel <ArrowRight size={15} />
          </button>
          <button
            type="button"
            className="tray-preset-btn"
            onClick={onLoadCult20}
            disabled={loadingCult20}
          >
            {loadingCult20 ? "Loading CULT20…" : "Or Load All 20 ($CULT20)"}
          </button>
        </div>
      ) : (
        <>
          <div className="tray-chips" role="list" aria-label="Selected basket tokens">
            {draft.items.map((item) => {
              const w = (telemetry.weightsByMint[item.mint] ?? 0) * 100;
              return (
                <div className="tray-chip" role="listitem" key={item.mint}>
                  <span className="tray-chip-sym">{item.symbol}</span>
                  <span className="tray-chip-wt tabular-nums">{w.toFixed(0)}%</span>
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
                <AlertTriangle size={14} /> Remove {telemetry.rejectedCount} flagged token(s)
              </span>
            ) : needMore > 0 ? (
              <span className="tray-flag">
                Add {needMore} more meme{needMore > 1 ? "s" : ""} (min 5 to launch)
              </span>
            ) : (
              <span className="tray-flag good">
                <ShieldCheck size={14} /> Ready to backtest &amp; launch
              </span>
            )}
          </div>

          <button type="button" className="tray-cta" onClick={onOpenComposer}>
            Backtest &amp; Launch ({count}) <ArrowRight size={16} />
          </button>
        </>
      )}
    </aside>
  );
}
