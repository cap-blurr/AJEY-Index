"use client";

import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { useAppShell } from "@/components/app/app-shell";

const ComposeStudio = dynamic(() => import("@/components/lab/compose-studio"), {
  loading: () => <div className="market-loading">Loading Create &amp; Backtest Studio…</div>,
});

export default function CreatePage() {
  const router = useRouter();
  const {
    basketDraft,
    setBasketDraft,
    xray,
    address,
    openWalletModal,
    signTransaction,
    loadCult20IntoTray,
    loadStarterPackIntoTray,
    notify,
  } = useAppShell();

  return (
    <ComposeStudio
      draft={basketDraft}
      xray={xray}
      address={address}
      onConnectWallet={openWalletModal}
      signTransaction={signTransaction}
      onChangeDraft={(updater) => setBasketDraft(updater)}
      onLoadCult20={loadCult20IntoTray}
      onLoadStarterPack={loadStarterPackIntoTray}
      onOpenVaults={(focusAddr) =>
        router.push(
          focusAddr ? `/app/vaults/${encodeURIComponent(focusAddr)}` : "/app/vaults",
        )
      }
      onOpenLeaderboards={() => router.push("/app/leaderboards")}
      onBackToDiscover={() => router.push("/app/discover")}
      onNotify={notify}
    />
  );
}
