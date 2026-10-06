import { NextResponse } from "next/server";
import { marketOverview } from "@/lib/markets/service";
export const maxDuration = 30;
export async function GET() {
  try {
    return NextResponse.json(await marketOverview(), {
      // The CDN answers from its copy at once and refreshes behind the scenes; the terminal polls every minute anyway.
      headers: { "Cache-Control": "public, max-age=15, s-maxage=45, stale-while-revalidate=60" },
    });
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error ? error.message : "Market data unavailable",
      },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }
}
