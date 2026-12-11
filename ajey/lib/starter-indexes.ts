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
];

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
  return `${origin}/app/vaults/${encodeURIComponent(vaultIdOrSymbol)}`;
}

export function buildVaultXShareUrl(params: {
  name: string;
  symbol: string;
  constituentCount: number;
  creatorFeePct?: number;
  permalink: string;
}): string {
  const text = `Just bundled ${params.constituentCount} live Solana memes into ${params.name} ($${params.symbol}) on AjeyMarkets — earning ${params.creatorFeePct ?? 60}% creator fee share on every mint & Zap.\n\nDon't pick one meme. Own the whole pool:`;
  return `https://x.com/intent/tweet?text=${encodeURIComponent(text)}&url=${encodeURIComponent(params.permalink)}`;
}
