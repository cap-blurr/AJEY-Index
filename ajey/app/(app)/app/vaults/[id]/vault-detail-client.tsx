"use client";

import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { useAppShell } from "@/components/app/app-shell";

const VaultDesk = dynamic(() => import("@/components/lab/vault-desk"), {
  loading: () => <div className="market-loading">Loading Solana Vault Desk…</div>,
});

export default function VaultDetailClient({
  focusVaultQuery,
}: {
  focusVaultQuery: string;
}) {
  const router = useRouter();
  const {
    address,
    xray,
    basketDraft,
    openWalletModal,
    signTransaction,
    notify,
  } = useAppShell();

  return (
    <VaultDesk
      address={address}
      xray={xray}
      draft={basketDraft}
      focusVaultQuery={focusVaultQuery}
      onSelectVaultRoute={(vaultId) =>
        router.replace(`/zap/${encodeURIComponent(vaultId)}`, { scroll: false })
      }
      onBrowseAllVaults={() => router.push("/app/vaults")}
      onConnectWallet={openWalletModal}
      signTransaction={signTransaction}
      onOpenLegacyLending={() => router.push("/app/sandbox?tab=v1")}
      onNotify={notify}
    />
  );
}
