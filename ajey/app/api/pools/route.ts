import { NextRequest, NextResponse } from "next/server";
export async function GET(request: NextRequest) {
  const page = Number(request.nextUrl.searchParams.get("page") ?? 1);
  if (!Number.isInteger(page) || page < 1 || page > 1000)
    return NextResponse.json({ error: "Invalid page." }, { status: 400 });
  try {
    const response = await fetch(
      `https://dlmm.datapi.meteora.ag/pools?page=${page}&page_size=10`,
      {
        signal: AbortSignal.timeout(10000),
        headers: { Accept: "application/json" },
      },
    );
    if (!response.ok) throw new Error("upstream");
    const body = (await response.json()) as {
      total: number;
      data: Array<{
        address: string;
        name: string;
        tvl: number;
        volume: { "24h": number };
        pool_config: { base_fee_pct: number };
        token_x: { address: string };
        token_y: { address: string };
        is_blacklisted: boolean;
      }>;
    };
    if (!Array.isArray(body.data)) throw new Error("schema");
    const pools = body.data
      .filter(
        (p) =>
          !p.is_blacklisted &&
          /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(p.address) &&
          Number.isFinite(p.tvl) &&
          Number.isFinite(p.volume?.["24h"]) &&
          Number.isFinite(p.pool_config?.base_fee_pct),
      )
      .map((p) => ({
        address: p.address,
        name: p.name,
        tvl: p.tvl,
        volume: p.volume["24h"],
        fee: p.pool_config.base_fee_pct,
        tokenX: p.token_x.address,
        tokenY: p.token_y.address,
      }));
    return NextResponse.json(
      {
        pools,
        total: body.total,
        fetchedAt: new Date().toISOString(),
        source: "Meteora DLMM",
        page,
      },
      { headers: { "Cache-Control": "public, max-age=15, s-maxage=30" } },
    );
  } catch {
    return NextResponse.json(
      { error: "Meteora’s live pool feed is unavailable. Retry in a moment." },
      { status: 503 },
    );
  }
}
