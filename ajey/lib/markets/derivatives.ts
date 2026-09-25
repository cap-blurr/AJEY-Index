import { z } from "zod";
const finite = z.coerce.number().finite();
const stats = z.object({
  price: finite.positive(),
  priceChange24H: finite,
  priceHigh24H: finite.positive(),
  priceLow24H: finite.positive(),
  volume: finite.nonnegative(),
});
const contracts = z.object({
  result: z.array(
    z.object({
      instrument_name: z.string(),
      base_currency: z.string(),
      kind: z.string(),
      expiration_timestamp: z.number(),
      strike: z.number().nonnegative().optional(),
      option_type: z.enum(["call", "put"]).optional(),
      is_active: z.boolean(),
    }),
  ),
});
const summaries = z.object({
  result: z.array(
    z.object({
      instrument_name: z.string(),
      base_currency: z.string(),
      quote_currency: z.string(),
      creation_timestamp: z.number(),
      bid_price: z.number().nonnegative().nullable(),
      ask_price: z.number().nonnegative().nullable(),
      mark_price: z.number().nonnegative().nullable(),
      mark_iv: z.number().nonnegative().optional(),
      open_interest: z.number().nonnegative(),
      volume: z.number().nonnegative(),
      underlying_price: z.number().nonnegative().optional(),
    }),
  ),
});
async function json(url: string) {
  const r = await fetch(url, {
    signal: AbortSignal.timeout(12000),
    cache: "no-store",
  });
  if (!r.ok) throw new Error(`Venue unavailable (${r.status})`);
  return r.json();
}
export async function futures() {
  const assets = [
    ["SOL", "So11111111111111111111111111111111111111112"],
    ["BTC", "3NZ9JMVBmGAqocybic2c7LQCJScmgsAZ6vQqTDzcqmJh"],
    ["ETH", "7vfCXTUXx5WJV5JADk17DUJ4ksgau7utNKj4b963voxs"],
  ];
  const results = await Promise.allSettled(
    assets.map(async ([asset, mint]) => ({
      asset,
      ...stats.parse(
        await json(`https://perps-api.jup.ag/v2/market-stats?mint=${mint}`),
      ),
    })),
  );
  return {
    source: "Jupiter Perpetuals",
    fetchedAt: new Date().toISOString(),
    markets: results.flatMap((r) =>
      r.status === "fulfilled" ? [r.value] : [],
    ),
    unavailable: results.flatMap((r, i) =>
      r.status === "rejected" ? [assets[i][0]] : [],
    ),
  };
}
export async function options() {
  const [raw, definitions] = await Promise.all([
    json(
      "https://www.deribit.com/api/v2/public/get_book_summary_by_currency?currency=USDC&kind=option",
    ),
    json(
      "https://www.deribit.com/api/v2/public/get_instruments?currency=USDC&kind=option&expired=false",
    ),
  ]);
  const byName = new Map(
    contracts
      .parse(definitions)
      .result.filter(
        (d) =>
          d.base_currency === "SOL" &&
          d.is_active &&
          d.expiration_timestamp > Date.now(),
      )
      .map((d) => [d.instrument_name, d]),
  );
  const rows = summaries
    .parse(raw)
    .result.flatMap((s) => {
      const d = byName.get(s.instrument_name);
      return d &&
        s.quote_currency === "USDC" &&
        d.option_type &&
        d.strike !== undefined
        ? [
            {
              ...s,
              strike: d.strike,
              expiry: d.expiration_timestamp,
              type: d.option_type,
            },
          ]
        : [];
    })
    .sort((a, b) => a.expiry - b.expiry || a.strike - b.strike);
  return {
    source: "Deribit",
    settlement:
      "External centralized venue; USDC premiums. Not Solana wallet settlement.",
    fetchedAt: new Date().toISOString(),
    markets: rows,
  };
}
export type FuturesData = Awaited<ReturnType<typeof futures>>;
export type OptionsData = Awaited<ReturnType<typeof options>>;
