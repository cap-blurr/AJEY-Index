import type { WeightingRule } from "@/lib/coingecko/risk-engine";
import type { Who } from "@/lib/landing/copy";

export type StarterIndexPack = {
  id: string;
  name: string;
  symbol: string;
  metaTag: string;
  vibeBadge: string;
  tagline: string;
  hostQuote: { who: Who; text: string };
  accent: string;
  rule: WeightingRule;
  maxCapPct: number;
  mintFeeBps: number;
  streamingFeeBps: number;
  symbols: string[];
};

export const STARTER_MEME_INDEXES: StarterIndexPack[] = [
  {
    id: "cult20",
    name: "The Culture 20",
    symbol: "CULT20",
    metaTag: "cult20",
    vibeBadge: "FLAGSHIP 20",
    tagline: "All 20 liquid Solana meme heavyweights in one ticker. Zero single-coin funerals.",
    hostQuote: {
      who: "django",
      text: "Why pray on one dog when you can own the whole zoo?",
    },
    accent: "#00e5ff",
    rule: "sqrt_mcap_capped",
    maxCapPct: 10,
    mintFeeBps: 10,
    streamingFeeBps: 200,
    symbols: [
      "GOHOME",
      "PENGU",
      "TRUMP",
      "Bonk",
      "USELESS",
      "$WIF",
      "Fartcoin",
      "ANSEM",
      "MELANIA",
      "BOME",
      "Ban",
      "jellyjelly",
      "POPCAT",
      "Pnut",
      "TROLL",
      "MOODENG",
      "neet",
      "MEW",
      "WOULD",
      "ZEREBRO",
    ],
  },
  {
    id: "dogpnd",
    name: "The Dog Pound",
    symbol: "DOGPND",
    metaTag: "dog-meta",
    vibeBadge: "CANINE ALPHA",
    tagline: "Every iconic Solana animal runner in one kennel. Hat stays on.",
    hostQuote: {
      who: "django",
      text: "Woke up in Miami with a strong feeling about dog coins. Still undefeated.",
    },
    accent: "#ff8a3d",
    rule: "sqrt_mcap_capped",
    maxCapPct: 22,
    mintFeeBps: 25,
    streamingFeeBps: 150,
    symbols: ["Bonk", "$WIF", "PENGU", "Pnut", "MOODENG", "BOME"],
  },
  {
    id: "catcbl",
    name: "Cat Cabal",
    symbol: "CATCBL",
    metaTag: "cat-cabal",
    vibeBadge: "9 LIVES",
    tagline: "Nine lives, one basket. The official feline hedge when dogs take a breather.",
    hostQuote: {
      who: "porky",
      text: "Cats knock glasses off tables, not your whole portfolio.",
    },
    accent: "#ff2e88",
    rule: "sqrt_mcap_capped",
    maxCapPct: 22,
    mintFeeBps: 25,
    streamingFeeBps: 150,
    symbols: ["POPCAT", "MEW", "PENGU", "MOODENG", "jellyjelly", "Ban"],
  },
  {
    id: "trench",
    name: "3AM Trench Survivors",
    symbol: "TRENCH",
    metaTag: "pump-graduates",
    vibeBadge: "3AM DEGEN",
    tagline: "Battle-tested Pump.fun graduates that refused to die in the trenches.",
    hostQuote: {
      who: "django",
      text: "Survived 4 drawdowns and 12 CT obituaries. Built different.",
    },
    accent: "#19d27c",
    rule: "sqrt_mcap_capped",
    maxCapPct: 20,
    mintFeeBps: 30,
    streamingFeeBps: 200,
    symbols: ["Fartcoin", "ANSEM", "Pnut", "Ban", "neet", "WOULD", "jellyjelly"],
  },
  {
    id: "aislop",
    name: "Sentient Slop Syndicate",
    symbol: "AISLOP",
    metaTag: "ai-brainrot",
    vibeBadge: "AI BRAINROT",
    tagline: "Terminally online AI agents, absurdism, and pure timeline brainrot.",
    hostQuote: {
      who: "porky",
      text: "The bots are trading memes about bots. At least cap the weights.",
    },
    accent: "#b98cff",
    rule: "sqrt_mcap_capped",
    maxCapPct: 22,
    mintFeeBps: 30,
    streamingFeeBps: 200,
    symbols: ["ZEREBRO", "Fartcoin", "GOHOME", "USELESS", "TROLL", "neet"],
  },
  {
    id: "meta6",
    name: "Miami Headline Chaos",
    symbol: "META6",
    metaTag: "breakout-meta",
    vibeBadge: "TIMELINE VOL",
    tagline: "PolitiFi fireworks paired with Solana blue-chip liquidity anchors.",
    hostQuote: {
      who: "porky",
      text: "Trades purely on breaking news and timeline meltdowns.",
    },
    accent: "#00e5ff",
    rule: "sqrt_mcap_capped",
    maxCapPct: 22,
    mintFeeBps: 25,
    streamingFeeBps: 150,
    symbols: ["GOHOME", "PENGU", "TRUMP", "Bonk", "USELESS", "$WIF"],
  },
];

export const MEME_NAME_SPINNER_POOL: Array<{
  name: string;
  ticker: string;
  metaTag: string;
}> = [
  { name: "Ramen to Lambo Basket", ticker: "RAMEN", metaTag: "degen-dream" },
  { name: "Left Curve Legends", ticker: "LEFT", metaTag: "left-curve" },
  { name: "Wife Changing Meta", ticker: "WIFE", metaTag: "moon-bag" },
  { name: "Zero Utility Max Vibes", ticker: "VIBES", metaTag: "pure-vibes" },
  { name: "Miami Poolside Cartel", ticker: "MIAMI", metaTag: "miami-pod" },
  { name: "Diamond Paws Syndicate", ticker: "PAWS", metaTag: "animal-meta" },
  { name: "Exit Liquidity Anonymous", ticker: "EXIT", metaTag: "rehab-basket" },
  { name: "3AM Green Candle Club", ticker: "CANDLE", metaTag: "night-shift" },
  { name: "Pure Uncut Hopium", ticker: "HOPIUM", metaTag: "bull-posting" },
  { name: "Generational Cope ETF", ticker: "COPE", metaTag: "trench-hedge" },
  { name: "Ocean Drive Degens", ticker: "OCEAN", metaTag: "synthwave" },
  { name: "Touch Grass Later Index", ticker: "GRASS", metaTag: "chronically-on" },
  { name: "No Sleep Solana Index", ticker: "NOSLP", metaTag: "24-7-trench" },
  { name: "Neon Flamingo Fund", ticker: "FLMGO", metaTag: "vice-city" },
  { name: "Whale Watching Basket", ticker: "WHALE", metaTag: "smart-money" },
  { name: "Cope Free Zone", ticker: "NOCOP", metaTag: "calm-hands" },
  { name: "Trench Survivor Fund", ticker: "SRVR", metaTag: "pump-grads" },
  { name: "Full Send Collective", ticker: "SEND", metaTag: "momentum" },
  { name: "Biscayne Bay Bull Run", ticker: "BSCYN", metaTag: "miami-bull" },
  { name: "Degen Pension Plan", ticker: "PENSN", metaTag: "retirement" },
  { name: "Ctrl Alt Pump Index", ticker: "CTRLP", metaTag: "breakout" },
  { name: "Midnight Liquidity Rush", ticker: "RUSH", metaTag: "late-night" },
  { name: "Anti Rug Insurance", ticker: "NORUG", metaTag: "diversified" },
  { name: "Timeline Alpha Basket", ticker: "ALPHA", metaTag: "ct-radar" },
  { name: "Bananas Only Portfolio", ticker: "NANAS", metaTag: "ape-mode" },
  { name: "Paper Hands Rehab", ticker: "REHAB", metaTag: "diamond-grip" },
  { name: "Solana Speedrun ETF", ticker: "SPEED", metaTag: "high-tps" },
  { name: "Chart Watchers Anonymous", ticker: "CHART", metaTag: "candle-stare" },
  { name: "Lambo Lease Syndicate", ticker: "LEASE", metaTag: "luxury-cope" },
  { name: "Vice City Volatility", ticker: "VICE", metaTag: "high-beta" },
  { name: "Moonshot Hedge Fund", ticker: "MOON", metaTag: "upside-pack" },
  { name: "Certified Cult Classics", ticker: "CLSC", metaTag: "blue-chip" },
  { name: "Rocket Fuel Reserve", ticker: "FUEL", metaTag: "breakout-meta" },
  { name: "Golden Porky Picks", ticker: "PORKY", metaTag: "host-approved" },
  { name: "Django Unchained Bags", ticker: "DJNGO", metaTag: "host-degen" },
  { name: "Meme Index 5000", ticker: "MX500", metaTag: "broad-meme" },
];

export function normalizeIndexName(name: string): string {
  return name.trim().toLowerCase().replace(/\s+/g, " ");
}

const STOP_WORDS = new Set(["THE", "TO", "OF", "AND", "FOR", "IN", "ON", "A", "AN", "INDEX", "BASKET", "FUND", "ETF"]);

export function suggestTickerFromName(name: string): string {
  const words = name
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9\s]/g, " ")
    .split(/\s+/)
    .filter(Boolean);
  if (words.length === 0) return "INDEX";
  const meaningful = words.filter((w) => !STOP_WORDS.has(w));
  const pool = meaningful.length > 0 ? meaningful : words;
  if (pool.length === 1) {
    return pool[0].slice(0, 6);
  }
  if (pool.length === 2) {
    const joined = `${pool[0].slice(0, 3)}${pool[1].slice(0, 3)}`;
    return joined.slice(0, 6);
  }
  const acronym = pool.map((w) => w[0]).join("");
  if (acronym.length >= 3) {
    return acronym.slice(0, 6);
  }
  return pool.join("").slice(0, 6);
}

export function getStarterMetaBySymbol(symbol: string): StarterIndexPack | undefined {
  const upper = symbol.trim().toUpperCase();
  return STARTER_MEME_INDEXES.find((s) => s.symbol.toUpperCase() === upper || s.id.toUpperCase() === upper);
}

export function resolveBasketRouteId(params: {
  basketAddress: string;
  registryId?: string | null;
}): string {
  return params.registryId?.trim() || params.basketAddress;
}

export function buildVaultSharePermalink(origin: string, vaultIdOrSymbol: string): string {
  return `${origin}/zap/${encodeURIComponent(vaultIdOrSymbol)}`;
}

export function buildVaultXShareUrl(params: {
  name: string;
  symbol: string;
  constituentCount: number;
  permalink: string;
}): string {
  const text = `Trade ${params.constituentCount} live Solana memes in 1 click — ${params.name} ($${params.symbol}) is live on AjeyMarkets.\n\nSkip juggling wallets or getting rugged on 1 coin. Zap in with SOL and sell back to SOL anytime:`;
  return `https://x.com/intent/tweet?text=${encodeURIComponent(text)}&url=${encodeURIComponent(params.permalink)}`;
}
