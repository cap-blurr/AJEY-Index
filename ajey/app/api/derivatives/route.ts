import { NextRequest, NextResponse } from "next/server";
import { futures, options } from "@/lib/markets/derivatives";
export const maxDuration = 30;
const cache = new Map<string, { at: number; data: unknown }>();
const running = new Map<string, Promise<unknown>>();
export async function GET(req: NextRequest) {
  const kind = req.nextUrl.searchParams.get("kind");
  if (kind !== "futures" && kind !== "options")
    return NextResponse.json(
      { error: "Choose futures or options" },
      { status: 400 },
    );
  try {
    let value = cache.get(kind);
    if (!value || Date.now() - value.at > 20_000) {
      if (!running.has(kind))
        running.set(
          kind,
          (kind === "futures" ? futures() : options())
            .then((data) => {
              cache.set(kind, { at: Date.now(), data });
              return data;
            })
            .finally(() => running.delete(kind)),
        );
      await running.get(kind);
      value = cache.get(kind);
    }
    return NextResponse.json(value!.data, {
      headers: { "Cache-Control": "public, max-age=10, s-maxage=15" },
    });
  } catch {
    return NextResponse.json(
      { error: "Market data is unavailable from the venue. Retry shortly." },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }
}
