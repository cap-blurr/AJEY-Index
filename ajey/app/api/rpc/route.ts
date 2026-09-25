import { NextRequest, NextResponse } from "next/server";
import { boundedJson, requestGuard } from "@/lib/server/http";
export const runtime = "nodejs";
export const maxDuration = 30;
const allowed = new Set([
  "getAccountInfo",
  "getMultipleAccounts",
  "getBalance",
  "getTokenAccountsByOwner",
  "getTokenAccountBalance",
  "getTokenSupply",
  "getLatestBlockhash",
  "getBlockHeight",
  "getSignatureStatuses",
  "getTransaction",
  "getSignaturesForAddress",
  "getMinimumBalanceForRentExemption",
  "getFeeForMessage",
  "getGenesisHash",
  "getVersion",
  "simulateTransaction",
  "sendTransaction",
]);
export async function POST(req: NextRequest) {
  const blocked = requestGuard(req, 120);
  if (blocked) return blocked;
  try {
    const body = (await boundedJson(req)) as {
      method?: string;
      params?: unknown[];
      id?: unknown;
      jsonrpc?: string;
    };
    if (
      Array.isArray(body) ||
      body.jsonrpc !== "2.0" ||
      !body.method ||
      !allowed.has(body.method) ||
      !Array.isArray(body.params)
    )
      return NextResponse.json(
        { error: "Unsupported RPC request." },
        { status: 400 },
      );
    const endpoint =
      process.env.SOLANA_RPC_URL ?? "https://api.devnet.solana.com";
    const response = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(20000),
      cache: "no-store",
    });
    if (!response.ok)
      return NextResponse.json(
        {
          jsonrpc: "2.0",
          id: body.id,
          error: {
            code: -32005,
            message: "Solana RPC is busy. Retry shortly.",
          },
        },
        { status: response.status === 429 ? 429 : 502 },
      );
    return new NextResponse(await response.text(), {
      headers: {
        "Content-Type": "application/json",
        "Cache-Control": "no-store",
      },
    });
  } catch {
    return NextResponse.json(
      { error: "Invalid request or RPC timeout." },
      { status: 400 },
    );
  }
}
