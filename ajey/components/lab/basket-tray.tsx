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
    <aside className="basket-dock" aria-label="Active basket builder dock">
      <div className="basket-dock-inner">
        <div className="basket-dock-left">
          <div className="basket-dock-title-row">
            <h2 className="tray-title">
              <Layers size={16} /> Your Basket ({count}/{MAX_BASKET_CONSTITUENTS})
            </h2>
            {count > 0 ? (
              <span className="tray-status-line">
                {telemetry.rejectedCount > 0 ? (
                  <span className="tray-flag danger">
                    <AlertTriangle size={13} /> Remove {telemetry.rejectedCount} flagged
                  </span>
                ) : needMore > 0 ? (
                  <span className="tray-flag">Add {needMore} more (min 5)</span>
                ) : (
                  <span className="tray-flag good">
                    <ShieldCheck size={13} /> Ready to launch
                  </span>
                )}
              </span>
            ) : (
              <span className="basket-dock-hint">
                Bunch a narrative, add coins below, or spin the Meme Wheel.
              </span>
            )}
          </div>

          {count > 0 && (
            <div className="basket-dock-chips" role="list" aria-label="Selected basket tokens">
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
                      <X size={12} />
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="basket-dock-actions">
          {count === 0 ? (
            <>
              <button type="button" className="tray-cta dock-btn" onClick={onOpenComposer}>
                <Sparkles size={15} /> Open Meme Spin Wheel <ArrowRight size={15} />
              </button>
              <button
                type="button"
                className="tray-preset-btn dock-btn"
                onClick={onLoadCult20}
                disabled={loadingCult20}
              >
                {loadingCult20 ? "Loading CULT20…" : "Load All 20 ($CULT20)"}
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                className="preset-chip clear-chip"
                onClick={onClear}
                title="Clear basket"
              >
                <Trash2 size={13} /> Clear
              </button>
              <button type="button" className="tray-cta dock-btn" onClick={onOpenComposer}>
                Backtest &amp; Launch ({count}) <ArrowRight size={15} />
              </button>
            </>
          )}
        </div>
      </div>
    </aside>
  );
}
