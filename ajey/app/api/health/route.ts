import { NextResponse } from "next/server";
import deploymentV2 from "@/config/devnet-v2.json";
import deploymentV1 from "@/config/devnet.json";

export async function GET() {
  return NextResponse.json(
    {
      service: "ajey",
      status: "ok",
      network: deploymentV2.network,
      protocol: deploymentV2.status,
      programId: deploymentV2.programId,
      v1Protocol: deploymentV1.status,
      mainnetTransactions: false,
      version: process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 7) ?? "local",
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
