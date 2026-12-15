import { NextRequest, NextResponse } from "next/server";
import { requestGuard } from "@/lib/server/http";
import { isCoinGeckoConfigured, type ApiTrace } from "@/lib/coingecko/client";
import {
  fetchCryptoNews,
  fetchFearAndGreedChart,
  fetchGlobalMarketData,
  fetchSearchTrending,
} from "@/lib/coingecko/endpoints";

export const maxDuration = 20;

function labelFromScore(score: number): string {
  if (score >= 75) return "Extreme Greed";
  if (score >= 55) return "Risk-On Greed";
  if (score >= 45) return "Neutral";
  if (score >= 25) return "Cautious Fear";
  return "Extreme Fear";
}

function formatSentiment(raw: string | null, score: number | null): string {
  if (raw) {
    const clean = raw.replace(/_/g, " ").replace(/\b\w/g, (ch) => ch.toUpperCase());
    return clean;
  }
  if (score !== null) return labelFromScore(score);
  return "Neutral";
}

export async function GET(req: NextRequest) {
  const blocked = requestGuard(req, 60);
  if (blocked) return blocked;

  if (!isCoinGeckoConfigured()) {
    return NextResponse.json(
      {
        configured: false,
        error: "COINGECKO_API_KEY is not configured on the server.",
      },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }

  const traces: ApiTrace[] = [];

  const [globalRes, fngRes, trendingRes, newsRes] = await Promise.allSettled([
    fetchGlobalMarketData(),
    fetchFearAndGreedChart("7"),
    fetchSearchTrending(),
    fetchCryptoNews(3),
  ]);

  const globalData = globalRes.status === "fulfilled" ? globalRes.value.global : null;
  if (globalRes.status === "fulfilled") traces.push(globalRes.value.trace);

  const fngPoints = fngRes.status === "fulfilled" ? fngRes.value.points : [];
  if (fngRes.status === "fulfilled") traces.push(fngRes.value.trace);

  const trendingCoins = trendingRes.status === "fulfilled" ? trendingRes.value.coins : [];
  if (trendingRes.status === "fulfilled") traces.push(trendingRes.value.trace);

  const headlines = newsRes.status === "fulfilled" ? newsRes.value.headlines : [];
  if (newsRes.status === "fulfilled") traces.push(newsRes.value.trace);

  const latestFng = fngPoints.length > 0 ? fngPoints[fngPoints.length - 1] : null;
  const earliestFng = fngPoints.length > 1 ? fngPoints[0] : null;
  const score = latestFng?.value ?? globalData?.fearAndGreedValue ?? null;
  const sentiment = formatSentiment(
    latestFng?.sentiment ?? globalData?.fearAndGreedSentiment ?? null,
    score,
  );
  const delta7d =
    latestFng && earliestFng ? Math.round(latestFng.value - earliestFng.value) : null;

  return NextResponse.json(
    {
      configured: true,
      regime: {
        score,
        sentiment,
        delta7d,
        marketCapChange24hPct: globalData?.marketCapChange24hPct ?? null,
        solDominancePct: globalData?.solDominancePct ?? null,
      },
      trending: trendingCoins.slice(0, 6),
      headlines: headlines.slice(0, 3),
      _xray: traces,
    },
    { headers: { "Cache-Control": "public, max-age=45, s-maxage=90" } },
  );
}
