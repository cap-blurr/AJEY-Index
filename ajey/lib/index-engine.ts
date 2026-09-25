export type Token = {
  id: string;
  symbol: string;
  name: string;
  cap: number;
  liquidity: number;
  age: number;
  graduated: boolean;
  category: string;
  change: number;
  color: string;
  emoji: string;
};
export type Holding = { token: Token; weight: number };
export type Index = {
  id: string;
  name: string;
  ticker: string;
  description: string;
  category: string;
  color: string;
  icon: string;
  count: number;
  change: number;
  risk: string;
  rule: string;
  holdings: Holding[];
};
const known = [
  ["BONK", "Bonk", 2100000000, "dog", "🐕", "#ff9e42"],
  ["WIF", "dogwifhat", 1450000000, "dog", "🎩", "#ceaa87"],
  ["POPCAT", "Popcat", 840000000, "cat", "😺", "#f4d69c"],
  ["BOME", "Book of Meme", 420000000, "culture", "📗", "#92bc78"],
  ["MEW", "cat in a dogs world", 370000000, "cat", "🐈", "#edd5e0"],
  ["PONKE", "Ponke", 290000000, "culture", "🐵", "#e0ac55"],
  ["MOODENG", "Moo Deng", 240000000, "culture", "🦛", "#9d93ab"],
  ["GIGA", "Gigachad", 180000000, "culture", "🗿", "#abaeb7"],
  ["FWOG", "Fwog", 130000000, "culture", "🐸", "#9cbf7e"],
  ["MOG", "Mog Coin", 115000000, "cat", "😹", "#e2b763"],
  ["GOAT", "Goatseus Maximus", 95000000, "culture", "🐐", "#aaa589"],
  ["FART", "Fartcoin", 88000000, "culture", "💨", "#adcbac"],
] as const;
// Deterministic fixtures, deliberately not represented as live token data or executable mints.
export const universe: Token[] = Array.from({ length: 1040 }, (_, i) => {
  const k = known[i];
  return {
    id: `sample-${i}`,
    symbol: k?.[0] ?? `MEME${String(i + 1).padStart(4, "0")}`,
    name: k?.[1] ?? `Sample meme ${i + 1}`,
    cap: k?.[2] ?? Math.round(80000000 / Math.pow(1 + (i - 12) / 8, 1.3)),
    liquidity: Math.max(25000, 9000000 / (i + 1)),
    age: i < 20 ? 400 - i * 9 : 1 + ((i * 17) % 200),
    graduated: i % 7 !== 0,
    category: k?.[3] ?? ["cat", "dog", "culture"][i % 3],
    change: Number((Math.sin(i * 2.13) * 15 + 3).toFixed(2)),
    color: k?.[5] ?? ["#74e3d5", "#a190f5", "#eb8bae"][i % 3],
    emoji: k?.[4] ?? ["✳", "✦", "◈"][i % 3],
  };
});
export function equalWeight(tokens: Token[]): Holding[] {
  return tokens.map((token) => ({ token, weight: 1 / tokens.length }));
}
export function selectTokens(
  tokens: Token[],
  rule: {
    minCap?: number;
    maxCap?: number;
    maxAge?: number;
    minLiquidity?: number;
    graduated?: boolean;
    category?: string;
    limit: number;
  },
) {
  if (!Number.isInteger(rule.limit) || rule.limit < 1 || rule.limit > 10000)
    throw new Error("Invalid constituent limit");
  return [...new Map(tokens.map((t) => [t.id, t])).values()]
    .filter(
      (t) =>
        Number.isFinite(t.cap) &&
        Number.isFinite(t.liquidity) &&
        t.cap >= (rule.minCap ?? 0) &&
        t.cap <= (rule.maxCap ?? Infinity) &&
        t.age <= (rule.maxAge ?? Infinity) &&
        t.liquidity >= (rule.minLiquidity ?? 0) &&
        (rule.graduated === undefined || t.graduated === rule.graduated) &&
        (!rule.category || t.category === rule.category),
    )
    .sort((a, b) => b.cap - a.cap || a.id.localeCompare(b.id))
    .slice(0, rule.limit);
}
export function compose(
  parts: { holdings: Holding[]; weight: number }[],
): Holding[] {
  if (
    !parts.length ||
    parts.some((p) => !Number.isFinite(p.weight) || p.weight < 0) ||
    Math.abs(parts.reduce((s, p) => s + p.weight, 0) - 1) > 1e-8
  )
    throw new Error("Allocations must total 100%");
  const merged = new Map<string, Holding>();
  for (const p of parts) {
    if (p.weight === 0) continue;
    if (
      !p.holdings.length ||
      p.holdings.some((h) => !Number.isFinite(h.weight) || h.weight <= 0) ||
      Math.abs(p.holdings.reduce((s, h) => s + h.weight, 0) - 1) > 1e-8
    )
      throw new Error("Invalid underlying index");
    for (const h of p.holdings) {
      const old = merged.get(h.token.id);
      merged.set(h.token.id, {
        token: h.token,
        weight: (old?.weight ?? 0) + h.weight * p.weight,
      });
    }
  }
  return [...merged.values()].sort(
    (a, b) => b.weight - a.weight || a.token.id.localeCompare(b.token.id),
  );
}
export function allocateCents(
  cents: number,
  holdings: Holding[],
): { token: Token; cents: number }[] {
  if (!Number.isSafeInteger(cents) || cents <= 0 || cents > 100000000)
    throw new Error("Enter an amount between $0.01 and $1,000,000");
  if (
    !holdings.length ||
    holdings.some((h) => !Number.isFinite(h.weight) || h.weight <= 0) ||
    Math.abs(holdings.reduce((s, h) => s + h.weight, 0) - 1) > 1e-8
  )
    throw new Error("Invalid basket weights");
  const rows = holdings.map((h, i) => ({
    token: h.token,
    cents: Math.floor(cents * h.weight),
    remainder: cents * h.weight - Math.floor(cents * h.weight),
    i,
  }));
  const left = cents - rows.reduce((s, r) => s + r.cents, 0);
  const ranked = [...rows].sort(
    (a, b) => b.remainder - a.remainder || a.i - b.i,
  );
  for (let i = 0; i < left; i++) ranked[i % ranked.length].cents++;
  return rows.map(({ token, cents }) => ({ token, cents }));
}
const specs = [
  {
    id: "ajey500",
    name: "Ajey 500",
    ticker: "A500",
    description: "The meme market. In one move.",
    category: "Broad market",
    color: "#a293ff",
    icon: "◈",
    count: 500,
    change: 8.42,
    risk: "High",
    rule: "The 500 largest sample memes by market cap, equally weighted.",
    tokens: universe.slice(0, 500),
  },
  {
    id: "bluechip",
    name: "The OGs",
    ticker: "OG20",
    description: "Big memes. Bigger cult followings.",
    category: "Large cap",
    color: "#58d6e8",
    icon: "✦",
    count: 20,
    change: 5.67,
    risk: "High",
    rule: "Sample tokens above $100M market cap, up to 20 constituents.",
    tokens: selectTokens(universe, { minCap: 100000000, limit: 20 }),
  },
  {
    id: "fresh",
    name: "Freshly Graduated",
    ticker: "FRESH",
    description: "Off the curve. Into the deep end.",
    category: "New graduates",
    color: "#f599cb",
    icon: "↗",
    count: 0,
    change: 14.28,
    risk: "Extreme",
    rule: "Graduated sample tokens under 14 days old with at least $25K liquidity.",
    tokens: selectTokens(universe, {
      graduated: true,
      maxAge: 14,
      minLiquidity: 25000,
      limit: 100,
    }),
  },
  {
    id: "rising",
    name: "Next Up",
    ticker: "NEXT",
    description: "Small caps. Main character energy.",
    category: "Mid cap",
    color: "#f5b96b",
    icon: "✳",
    count: 100,
    change: -2.31,
    risk: "Very high",
    rule: "Sample market caps between $1M and $100M, up to 100 constituents.",
    tokens: selectTokens(universe, {
      minCap: 1000000,
      maxCap: 100000000,
      limit: 100,
    }),
  },
  {
    id: "cats",
    name: "Cat Civilization",
    ticker: "MEOW",
    description: "Nine lives. One basket.",
    category: "Culture",
    color: "#c6a4fa",
    icon: "♧",
    count: 50,
    change: 11.06,
    risk: "Very high",
    rule: "The 50 largest cat-themed sample tokens, equally weighted.",
    tokens: selectTokens(universe, { category: "cat", limit: 50 }),
  },
  {
    id: "all",
    name: "The Whole Internet",
    ticker: "WEB1K",
    description: "A little bit of every timeline.",
    category: "Broad market",
    color: "#86dbc5",
    icon: "◎",
    count: 1040,
    change: 6.83,
    risk: "Very high",
    rule: "All 1,040 sample tokens, equally weighted. A scale and composition demonstration.",
    tokens: universe,
  },
];
export const indexes: Index[] = specs.map(({ tokens, ...s }) => ({
  ...s,
  count: tokens.length,
  holdings: equalWeight(tokens),
}));
export function sparkline(seed: number, points = 48) {
  return Array.from(
    { length: points },
    (_, i) =>
      20 +
      Math.sin(i * 0.7 + seed) * 4 +
      Math.sin(i * 1.9 + seed) * 2 +
      i * (0.55 + seed * 0.03),
  );
}
export type Position = {
  id: string;
  indexId: string;
  name: string;
  amount: number;
  date: string;
  holdings: Holding[];
};
export function validatePositions(value: unknown): Position[] {
  if (!Array.isArray(value)) return [];
  return value.filter(
    (p): p is Position =>
      !!p &&
      typeof p.id === "string" &&
      typeof p.name === "string" &&
      typeof p.indexId === "string" &&
      Number.isSafeInteger(p.amount) &&
      p.amount > 0 &&
      p.amount <= 100000000 &&
      typeof p.date === "string" &&
      Array.isArray(p.holdings) &&
      p.holdings.length > 0 &&
      p.holdings.every(
        (h: Holding) =>
          h?.token &&
          typeof h.token.id === "string" &&
          typeof h.token.symbol === "string" &&
          typeof h.token.name === "string" &&
          typeof h.token.color === "string" &&
          typeof h.token.emoji === "string" &&
          Number.isFinite(h.weight) &&
          h.weight > 0,
      ) &&
      Math.abs(
        p.holdings.reduce((s: number, h: Holding) => s + h.weight, 0) - 1,
      ) < 1e-8,
  );
}
