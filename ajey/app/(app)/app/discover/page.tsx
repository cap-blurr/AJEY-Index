"use client";

import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { useAppShell } from "@/components/app/app-shell";
import BasketTray from "@/components/lab/basket-tray";

const DiscoverMetas = dynamic(() => import("@/components/lab/discover-metas"), {
  loading: () => <div className="market-loading">Loading CoinGecko Meta Radar…</div>,
});

export default function DiscoverPage() {
  const router = useRouter();
  const {
    basketDraft,
    setBasketDraft,
    xray,
    toggleDraftToken,
    bunchDraftTokens,
    loadCult20IntoTray,
    loadStarterPackIntoTray,
    loadingCult20,
    notify,
  } = useAppShell();

  return (
    <div className="discover-fullwidth">
      <DiscoverMetas
        draft={basketDraft}
        xray={xray}
        onToggleToken={toggleDraftToken}
        onBunchTokens={bunchDraftTokens}
        onLoadCult20={loadCult20IntoTray}
        onLoadStarterPack={loadStarterPackIntoTray}
        onTradeStarterSymbol={(symbol) =>
          router.push(`/zap/${encodeURIComponent(symbol.toLowerCase())}`)
        }
        onNotify={notify}
      />
      <BasketTray
        draft={basketDraft}
        onRemoveMint={(mint) =>
          setBasketDraft((prev) => ({
            ...prev,
            items: prev.items.filter((i) => i.mint !== mint),
          }))
        }
        onClear={() => setBasketDraft((prev) => ({ ...prev, items: [] }))}
        onLoadCult20={() => void loadCult20IntoTray(false)}
        loadingCult20={loadingCult20}
        onOpenComposer={() => router.push("/app/create")}
      />
    </div>
  );
}
