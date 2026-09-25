import { NextRequest, NextResponse } from "next/server";
import { requestGuard } from "@/lib/server/http";
import { mintSchema, fresh } from "@/lib/markets/engine";
import { liveTokens } from "@/lib/markets/service";
import { z } from "zod";
export const maxDuration = 30;
const quote = z.object({
  inputMint: mintSchema,
  outputMint: mintSchema,
  inAmount: z.string().regex(/^\d+$/),
  outAmount: z.string().regex(/^\d+$/),
  router: z.string(),
  priceImpactPct: z.coerce.number().finite().optional(),
  feeBps: z.number().optional(),
});
export async function GET(req: NextRequest) {
  const guard = requestGuard(req, 10);
  if (guard) return guard;
  const mint = mintSchema.safeParse(req.nextUrl.searchParams.get("mint"));
  const amount = req.nextUrl.searchParams.get("amount") ?? "";
  if (
    !mint.success ||
    !/^\d{1,6}(\.\d{1,6})?$/.test(amount) ||
    Number(amount) < 1 ||
    Number(amount) > 10000
  )
    return NextResponse.json(
      { error: "Enter 1–10,000 USDC with at most six decimals." },
      { status: 400 },
    );
  try {
    const token = (await liveTokens()).find((t) => t.id === mint.data);
    if (!token || !token.isVerified || !fresh(token))
      return NextResponse.json(
        { error: "A verified token with a fresh price is required." },
        { status: 400 },
      );
    const [whole, fraction = ""] = amount.split(".");
    const atomic = (
      BigInt(whole) * 1000000n +
      BigInt(fraction.padEnd(6, "0"))
    ).toString();
    const inputMint = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
    const params = new URLSearchParams({
      inputMint,
      outputMint: token.id,
      amount: atomic,
    });
    const r = await fetch(`https://api.jup.ag/swap/v2/order?${params}`, {
      signal: AbortSignal.timeout(12000),
      headers: process.env.JUPITER_API_KEY
        ? { "x-api-key": process.env.JUPITER_API_KEY }
        : {},
      cache: "no-store",
    });
    if (!r.ok) throw new Error("Jupiter could not quote this trade.");
    const data = quote.parse(await r.json());
    if (
      data.inputMint !== inputMint ||
      data.outputMint !== token.id ||
      data.inAmount !== atomic ||
      BigInt(data.outAmount) === 0n
    )
      throw new Error("No valid route returned.");
    return NextResponse.json(
      {
        ...data,
        decimals: token.decimals,
        symbol: token.symbol,
        quotedAt: new Date().toISOString(),
        execution: "Continue on Jupiter to review and sign.",
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch {
    return NextResponse.json(
      {
        error:
          "Jupiter quote unavailable. No order was submitted. Retry shortly.",
      },
      { status: 503 },
    );
  }
}
