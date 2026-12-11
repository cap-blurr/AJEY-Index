"use client";

import dynamic from "next/dynamic";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { useAppShell } from "@/components/app/app-shell";

const SecurityAdminConsole = dynamic(
  () => import("@/components/lab/security-admin"),
  { loading: () => <div className="market-loading">Loading Distributed Admin &amp; Security Console…</div> },
);

const WalletAudit = dynamic(() => import("@/components/lab/wallet-audit"), {
  loading: () => <div className="market-loading">Loading Solana Wallet Risk Audit…</div>,
});

function SecurityContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const activeTab = searchParams.get("tab") === "wallet" ? "wallet" : "security";
  const {
    address,
    xray,
    openWalletModal,
    signTransaction,
    loadCult20IntoTray,
    notify,
  } = useAppShell();

  return (
    <div className="vaults-desk-wrap">
      <div className="vaults-subnav" role="tablist" aria-label="Security and wallet audit tabs">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "security"}
          className={activeTab === "security" ? "active" : ""}
          onClick={() => router.replace("/app/security", { scroll: false })}
        >
          Distributed Admin &amp; Fee Security (5-Role Matrix)
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "wallet"}
          className={activeTab === "wallet" ? "active" : ""}
          onClick={() => router.replace("/app/security?tab=wallet", { scroll: false })}
        >
          Wallet Rug &amp; Concentration Audit
        </button>
      </div>

      {activeTab === "security" ? (
        <SecurityAdminConsole
          connectedAddress={address}
          onConnectWallet={openWalletModal}
          signTransaction={signTransaction}
          onNotify={notify}
        />
      ) : (
        <WalletAudit
          connectedAddress={address}
          xray={xray}
          onConnectWallet={openWalletModal}
          onDeriskIntoCult20={() => void loadCult20IntoTray(true)}
        />
      )}
    </div>
  );
}

export default function SecurityPage() {
  return (
    <Suspense fallback={<div className="market-loading">Loading Security Console…</div>}>
      <SecurityContent />
    </Suspense>
  );
}
