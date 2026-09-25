import { z } from "zod";

export const mintSchema = z.string().regex(/^[1-9A-HJ-NP-Za-km-z]{32,44}$/);
export const tokenSchema = z.object({
  id: mintSchema,
  name: z.string().max(160),
  symbol: z.string().max(40),
  icon: z.string().url().optional(),
  decimals: z.number().int().min(0).max(18),
  usdPrice: z.number().positive().finite(),
  mcap: z.number().nonnegative().finite().default(0),
  liquidity: z.number().nonnegative().finite().default(0),
  isVerified: z.boolean().default(false),
  tags: z.array(z.string()).default([]),
  updatedAt: z.string().datetime({ offset: true }),
  stats24h: z
    .object({
      priceChange: z.number().finite().optional(),
      buyVolume: z.number().nonnegative().finite().optional(),
      sellVolume: z.number().nonnegative().finite().optional(),
    })
    .default({}),
  audit: z
    .object({
      isSus: z.unknown().optional(),
      mintAuthorityDisabled: z.boolean().optional(),
      freezeAuthorityDisabled: z.boolean().optional(),
    })
    .default({}),
});
export type MarketToken = z.infer<typeof tokenSchema>;
export const PRICE_MAX_AGE = 15 * 60_000;
export function fresh(token: MarketToken, now = Date.now()) {
  const age = now - Date.parse(token.updatedAt);
  return age >= -60_000 && age <= PRICE_MAX_AGE;
}
export function normalizeTokens(raw: unknown): MarketToken[] {
  if (!Array.isArray(raw))
    throw new Error("Jupiter returned an invalid token universe.");
  const tokens = new Map<string, MarketToken>();
  for (const row of raw) {
    const parsed = tokenSchema.safeParse(row);
    if (!parsed.success) continue;
    const previous = tokens.get(parsed.data.id);
    if (
      !previous ||
      Date.parse(previous.updatedAt) < Date.parse(parsed.data.updatedAt)
    )
      tokens.set(parsed.data.id, parsed.data);
  }
  return [...tokens.values()];
}
export function eligibleMemes(tokens: MarketToken[], now = Date.now()) {
  return tokens
    .filter(
      (t) =>
        t.isVerified &&
        !Object.hasOwn(t.audit, "isSus") &&
        t.tags.includes("meme") &&
        t.mcap >= 100_000 &&
        t.liquidity >= 25_000 &&
        t.audit.mintAuthorityDisabled === true &&
        t.audit.freezeAuthorityDisabled === true &&
        fresh(t, now),
    )
    .sort((a, b) => b.mcap - a.mcap || a.id.localeCompare(b.id));
}
export const definitionSchema = z
  .object({
    id: z.enum(["aj500", "meme20", "next100"]),
    name: z.string(),
    ticker: z.string(),
    description: z.string(),
    target: z.number().int().positive().max(500),
    inceptionAt: z.string().datetime(),
    rebalanceAt: z.string().datetime(),
    inceptionLevel: z.literal(1000),
    holdings: z
      .array(
        z.object({
          mint: mintSchema,
          symbol: z.string(),
          name: z.string(),
          units: z.number().positive().finite(),
          referencePrice: z.number().positive().finite(),
        }),
      )
      .min(1)
      .max(500),
  })
  .superRefine((d, ctx) => {
    if (
      new Set(d.holdings.map((h) => h.mint)).size !== d.holdings.length ||
      d.holdings.length > d.target
    )
      ctx.addIssue({ code: "custom", message: "Invalid constituent set" });
  });
export type Definition = z.infer<typeof definitionSchema>;
export const snapshotSchema = z.object({
  version: z.literal(1),
  methodology: z.literal("ajey-meme-v1"),
  observedAt: z.string().datetime(),
  source: z.literal("Jupiter Tokens V2"),
  universeCount: z.number().int().nonnegative(),
  eligibleCount: z.number().int().nonnegative(),
  indexes: z.array(definitionSchema).length(3),
  history: z
    .array(
      z.object({
        at: z.string().datetime(),
        levels: z.record(z.string(), z.number().positive().finite().nullable()),
      }),
    )
    .max(2160),
});
export type Snapshot = z.infer<typeof snapshotSchema>;
export function valueIndex(
  definition: Definition,
  tokens: MarketToken[],
  now = Date.now(),
) {
  const byMint = new Map(tokens.map((t) => [t.id, t]));
  const referenceValue = definition.holdings.reduce(
    (sum, h) => sum + h.units * h.referencePrice,
    0,
  );
  const holdings = definition.holdings.map((h) => {
    const token = byMint.get(h.mint);
    const valid = !!token && fresh(token, now);
    return {
      ...h,
      rebalanceWeight: (h.units * h.referencePrice) / referenceValue,
      token: token ?? null,
      value: valid ? h.units * token.usdPrice : null,
    };
  });
  const missing = holdings.filter((h) => h.value === null).length;
  const level = missing ? null : holdings.reduce((s, h) => s + h.value!, 0);
  return {
    ...definition,
    level,
    missing,
    sinceInception:
      level === null ? null : (level / definition.inceptionLevel - 1) * 100,
    holdings: holdings.map((h) => ({
      ...h,
      weight: level === null ? null : h.value! / level,
    })),
  };
}
export function createSnapshot(
  tokens: MarketToken[],
  previous?: Snapshot,
  now = Date.now(),
): Snapshot {
  if (tokens.length < 1000)
    throw new Error(
      "Universe coverage below 1,000; refusing to publish a partial discovery response.",
    );
  const eligible = eligibleMemes(tokens, now);
  if (eligible.length < 50)
    throw new Error("Fewer than 50 eligible memes; publication halted.");
  const at = new Date(now).toISOString();
  // Membership changes only on the first successful run in a new UTC calendar month.
  const rebalance =
    !previous || previous.indexes[0].rebalanceAt.slice(0, 7) !== at.slice(0, 7);
  const specs = [
    {
      id: "aj500" as const,
      name: "AJ 500",
      ticker: "AJ500",
      target: 500,
      description: "The meme market, minus the guesswork.",
      rows: eligible,
    },
    {
      id: "meme20" as const,
      name: "The Culture 20",
      ticker: "CULT20",
      target: 20,
      description: "Twenty heavyweights. All internet culture.",
      rows: eligible,
    },
    {
      id: "next100" as const,
      name: "Next Up",
      ticker: "NEXT100",
      target: 100,
      description: "The next wave. Memes below $100m market cap.",
      rows: eligible.filter((t) => t.mcap < 100_000_000),
    },
  ];
  const indexes = rebalance
    ? specs.map((spec) => {
        const old = previous?.indexes.find((i) => i.id === spec.id);
        const level = old ? valueIndex(old, tokens, now).level : 1000;
        if (level === null)
          throw new Error(
            "Cannot rebalance while an existing constituent lacks a fresh price.",
          );
        const rows = spec.rows.slice(0, spec.target);
        if (!rows.length) throw new Error("Empty index");
        return {
          id: spec.id,
          name: spec.name,
          ticker: spec.ticker,
          target: spec.target,
          description: spec.description,
          inceptionAt: old?.inceptionAt ?? at,
          rebalanceAt: at,
          inceptionLevel: 1000 as const,
          holdings: rows.map((t) => ({
            mint: t.id,
            symbol: t.symbol,
            name: t.name,
            units: level / rows.length / t.usdPrice,
            referencePrice: t.usdPrice,
          })),
        };
      })
    : previous.indexes;
  const levels = Object.fromEntries(
    indexes.map((d) => [d.id, valueIndex(d, tokens, now).level]),
  );
  const history = [
    ...(previous?.history ?? []).filter((h) => h.at !== at),
    { at, levels },
  ].slice(-2160);
  return snapshotSchema.parse({
    version: 1,
    methodology: "ajey-meme-v1",
    observedAt: at,
    source: "Jupiter Tokens V2",
    universeCount: tokens.length,
    eligibleCount: eligible.length,
    indexes,
    history,
  });
}
export const etfMints = new Set([
  "XsoCS1TfEyfFhfvj8EtZ528L3CaKBDBRqRapnBbDF2W", // SPYx
  "Xs8S1uUs1zvS2p7iwtsG3b6fkhpvmwz4GYU3gWAmWHZ", // QQQx
  "Xsv9hRk1z5ystj9MhnA7Lq4vjSsLwzL2nxrwmwtD3re", // GLDx
  "XsbELVbLGBkn7xfMfyYuUipKGt1iRUc2B7pYRvFTFu3", // IWMx
  "XsYD72ntjj7ZwoFDZCDmN2gamTcLpnywqvG7PQN5vCN", // SGOVx
]);
