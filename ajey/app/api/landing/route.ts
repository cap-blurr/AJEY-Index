import { NextResponse } from "next/server";
import snapshot from "@/data/market-snapshot.json";
import { landingPayload, snapshotFeed } from "@/lib/landing/market-feed";
import { marketOverview } from "@/lib/markets/service";

export const maxDuration = 30;

/** The few kilobytes the landing page needs, shaped on the server instead of shipping the whole market overview. */
export async function GET() {
  try {
    return NextResponse.json(landingPayload(await marketOverview(), snapshotFeed(snapshot)), {
      // Stale copies are served instantly while the CDN refreshes in the background; a ticker can be minutes old.
      headers: { "Cache-Control": "public, max-age=15, s-maxage=45, stale-while-revalidate=300" },
    });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Market data unavailable" },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }
}
