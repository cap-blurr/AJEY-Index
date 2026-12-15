"use client";

import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { useAppShell } from "@/components/app/app-shell";

const UserDashboard = dynamic(() => import("@/components/lab/user-dashboard"), {
  loading: () => <div className="market-loading">Loading your portfolio &amp; SOL fees…</div>,
});

export default function DashboardPage() {
  const router = useRouter();
  const {
    address,
    solBalance,
    activity,
    openWalletModal,
    signTransaction,
    refreshSolBalance,
    notify,
  } = useAppShell();

  return (
    <UserDashboard
      address={address}
      solBalance={solBalance}
      activity={activity}
      onConnectWallet={openWalletModal}
      signTransaction={signTransaction}
      onRefreshSol={refreshSolBalance}
      onOpenZap={(id, mode) =>
        router.push(
          mode === "sell"
            ? `/zap/${encodeURIComponent(id)}?mode=sell`
            : `/zap/${encodeURIComponent(id)}`,
        )
      }
      onOpenDiscover={() => router.push("/app/discover")}
      onOpenCreate={() => router.push("/app/create")}
      onNotify={notify}
    />
  );
}
