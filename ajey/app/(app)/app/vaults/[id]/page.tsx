"use client";

import dynamic from "next/dynamic";
import { useParams, useRouter } from "next/navigation";
import { useAppShell } from "@/components/app/app-shell";

const VaultDesk = dynamic(() => import("@/components/lab/vault-desk"), {
  loading: () => <div className="market-loading">Loading Solana Devnet Vault Desk…</div>,
});

export default function VaultDetailPage() {
  const params = useParams<{ id?: string }>();
  const router = useRouter();
  const {
    address,
    xray,
    basketDraft,
    openWalletModal,
    signTransaction,
    notify,
  } = useAppShell();

  const focusVaultQuery =
    typeof params?.id === "string" ? decodeURIComponent(params.id) : "";

  return (
    <VaultDesk
      address={address}
      xray={xray}
      draft={basketDraft}
      focusVaultQuery={focusVaultQuery}
      onSelectVaultRoute={(vaultId) =>
        router.replace(`/app/vaults/${encodeURIComponent(vaultId)}`, { scroll: false })
      }
      onConnectWallet={openWalletModal}
      signTransaction={signTransaction}
      onOpenLegacyLending={() => router.push("/app/sandbox?tab=v1")}
      onNotify={notify}
    />
  );
}
