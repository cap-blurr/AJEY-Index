import { NextResponse } from "next/server";
import deployment from "@/config/devnet.json";
export async function GET() {
  return NextResponse.json(
    {
      service: "ajey",
      status: "ok",
      network: deployment.network,
      protocol: deployment.status,
      mainnetTransactions: false,
      version: process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 7) ?? "local",
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
