import { NextRequest, NextResponse } from "next/server";
import { requestGuard } from "@/lib/server/http";
import { isCoinGeckoConfigured, type ApiTrace } from "@/lib/coingecko/client";
import { fetchKeyUsage, fetchPing } from "@/lib/coingecko/endpoints";

export const maxDuration = 20;

export async function GET(req: NextRequest) {
  const blocked = requestGuard(req, 60);
  if (blocked) return blocked;

  const configured = isCoinGeckoConfigured();
  const attribution = {
    text: "Data provided by CoinGecko",
    url: "https://www.coingecko.com/en/api?utm_source=ajeymarkets&utm_medium=referral",
  };

  if (!configured) {
    return NextResponse.json(
      {
        configured: false,
        provider: "coingecko-pro",
        attribution,
        message: "Set COINGECKO_API_KEY in server environment to enable live CoinGecko Analyst endpoints.",
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  }

  const traces: ApiTrace[] = [];
  try {
    const [pingResult, usageResult] = await Promise.all([fetchPing(), fetchKeyUsage()]);
    traces.push(pingResult.trace, usageResult.trace);

    return NextResponse.json(
      {
        configured: true,
        provider: "coingecko-pro",
        attribution,
        ping: pingResult.geckoSays,
        usage: usageResult.usage,
        _xray: traces,
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return NextResponse.json(
      {
        configured: true,
        provider: "coingecko-pro",
        attribution,
        error: error instanceof Error ? error.message : "Failed to verify CoinGecko API status",
      },
      { status: 502, headers: { "Cache-Control": "no-store" } },
    );
  }
}
