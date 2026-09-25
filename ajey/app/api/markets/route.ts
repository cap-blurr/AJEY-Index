import { NextResponse } from "next/server";
import { marketOverview } from "@/lib/markets/service";
export const maxDuration = 30;
export async function GET() {
  try {
    return NextResponse.json(await marketOverview(), {
      headers: { "Cache-Control": "public, max-age=15, s-maxage=45" },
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
