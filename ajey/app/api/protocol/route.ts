import { NextResponse } from "next/server";
import deployment from "@/config/devnet.json";
export async function GET() {
  return NextResponse.json(
    {
      ...deployment,
      transactionsEnabled:
        deployment.status === "deployed" &&
        process.env.AJEY_TRANSACTIONS_ENABLED === "true",
      rpcPath: "/api/rpc",
      explorer: "https://explorer.solana.com",
      mainnetEnabled: false,
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
