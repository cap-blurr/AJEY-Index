"use client";

import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { useAppShell } from "@/components/app/app-shell";

const Leaderboards = dynamic(() => import("@/components/lab/leaderboards"), {
  loading: () => <div className="market-loading">Loading Live Meme Index Leaderboards…</div>,
});

export default function LeaderboardsPage() {
  const router = useRouter();
  const { xray, remixLeaderboardVault, notify } = useAppShell();

  return (
    <Leaderboards
      xray={xray}
      onTradeVault={(basketIdOrAddr) =>
        router.push(`/app/vaults/${encodeURIComponent(basketIdOrAddr)}`)
      }
      onRemixVault={remixLeaderboardVault}
      onOpenCreate={() => router.push("/app/create")}
      onNotify={notify}
    />
  );
}
