// Every string on the landing page. Edit freely; components only read from here.

export type Who = "django" | "porky";

/** X handles without "@". An empty handle hides its link. */
export const social = { django: "", porky: "", pod: "" };

type Host = {
  name: string;
  short: string;
  role: string;
  tag: string;
  stats: [label: string, value: number][];
  bio: string;
  quote: string;
  handle: string;
  imageAlt: string;
};

export const hosts = {
  django: {
    name: "Django",
    short: "Django",
    role: "THE BULL",
    tag: "BULL",
    stats: [["HOPIUM", 99], ["PATIENCE", 12], ["CONVICTION", 100]],
    bio: "Woke up in Miami in 2020 with no memory and a strong feeling about dog coins. Has never once sold.",
    quote: "Number go up.",
    handle: social.django,
    imageAlt: "Django, an ape in a panama hat, gold aviators and a green bull-print shirt, standing with his hands in his pockets.",
  },
  porky: {
    name: "Porky Peppa",
    short: "Porky",
    role: "THE BEAR",
    tag: "BEAR",
    stats: [["REALISM", 97], ["FUN", 8], ["TOLD-YOU-SO", 100]],
    bio: "Same morning, different beach. Reads the charts, reads the room, and somehow still ends up here.",
    quote: "I've seen this movie before.",
    handle: social.porky,
    imageAlt: "Porky, a pig in a navy cap, tortoiseshell sunglasses, a red Hawaiian shirt and a gold chain, standing with his hands in his pockets.",
  },
} satisfies Record<Who, Host>;

export const copy = {
  meta: {
    title: "AjeyMarkets — Don't pick a meme. Own them all.",
    description: "The whole Solana meme market in one index. Hosted by Django and Porky, live from Miami.",
  },
  nav: {
    links: [
      { href: "#how", label: "How it works" },
      { href: "#board", label: "The board" },
      { href: "#hosts", label: "The hosts" },
      { href: "#lore", label: "Lore" },
    ],
    cta: "Enter app",
  },
  hero: {
    title: "DON'T PICK A MEME.",
    punch: "Own them all.",
    sub: "The whole Solana meme market in one token. Hosted by two guys who really shouldn't be giving advice.",
    coverSub: "The whole Solana meme market in one token. Press play for the story from Miami, or jump straight into the index.",
    playTape: "Play tape",
    scrollCta: "Scroll down to play",
    unmute: "Unmute podcast",
    soundOn: "ON AIR · Sound on",
    watchWithSound: "Watch with sound",
    cinemaView: "Cinema view",
    showTitle: "Show title",
    restartVideo: "Replay clip",
    primary: "Explore the AJ 500",
    secondary: "Meet the hosts",
    imageAlt: "Django the ape and Porky the pig recording their podcast in deck chairs by an infinity pool at sunset, with the Miami skyline behind them.",
  },
  problem: {
    eyebrow: "EP. 01 — THE PROBLEM",
    title: ["PICKING MEMES", "IS A CASINO."],
    line: "For every runner, a graveyard of rugs.",
    porky: "Bought the top. Again.",
    slotLabel: "A slot machine of meme coins landing on three skulls: rugged.",
    stamp: "RUGGED",
    imageAlt: "Porky slumped in a gaming chair at 3 a.m., staring at a wall of monitors full of crashing red charts.",
  },
  idea: {
    eyebrow: "So Django had an idea…",
    title: "DON'T PICK ONE.",
    punch: "Buy the whole pool.",
    django: "What if we just bought… everything?",
    porky: "…that's actually not stupid.",
    imageAlt: "Django cannonballing into an infinity pool filled with gold coins while Porky watches from a sun lounger, unimpressed.",
  },
  how: {
    eyebrow: "EP. 02 — THE PLAN",
    title: "HOW IT WORKS",
    pick: {
      title: "Pick a meta — or launch one",
      text: "CoinGecko screens live Solana metas, pool depth, and rug risk. Grab a live vault like $CULT20 or $CATCBL, or bundle 5–20 coins into your own index and earn 60% of vault fees.",
    },
    hold: {
      title: "Zap in once. Own the basket.",
      text: "One SOL Zap or atomic mint gives you a single composable SPL share token backed by every coin inside — up to 20 tokens packed into one Solana transaction.",
      badge: "LIVE ON DEVNET",
      porky: "One SPL share token. Unstoppable exit. Even I respect the math.",
    },
    rules: {
      title: "Rules cap, weight & rebalance",
      text: "Capped √mcap weights (10% max) stop one whale coin from hijacking your bag, while live CoinGecko 2% pool-depth caps and rules rotate dead coins out.",
      note: "Illustration — live composition updates inside /app.",
    },
    porky: "No vibes. Just on-chain rules and live CoinGecko depth.",
    versus: {
      title: "WHY AJEY BEATS THE TRENCHES",
      sub: "Django ran the casino playbook since 2021. Porky ran the numbers. Here is why owning the whole meta beats sniping single coins.",
      djangoPitch: "I used to ape one dog coin off a 3 a.m. Telegram call, blink, and watch the dev pull the LP. Spread the same bet across 10–20 screened memes and one rug can't kill your bag—you actually catch the runners.",
      porkyReply: "Rare Django W. Single-coin hunting on bots and launchpads has terrible base rates. Capped √mcap baskets backed by CoinGecko liquidity data turn pure casino variance into a real Solana financial primitive.",
      oldLabel: "Old Way (Single Coins, Bots & Launchpads)",
      newLabel: "AjeyMarkets (CoinGecko Data + Solana Vaults)",
      rows: [
        {
          axis: "Risk & Survival",
          old: "One rug, dev dump, or silent LP drain wipes 100% of the trade.",
          ajey: "Spread across 5–20 coins with capped √mcap weights (10% max) so one zero cannot sink the basket.",
        },
        {
          axis: "Discovery & Checks",
          old: "Chasing blind X/TG calls with zero proof of depth, wash volume, or holder spread.",
          ajey: "CoinGecko Analyst + GeckoTerminal risk gates, concentration audits, and 90-day OHLCV backtests before you buy.",
        },
        {
          axis: "Execution & Exit",
          old: "Juggling 15 manual swaps, scattered bags, and getting farmed by snipers on every entry.",
          ajey: "1-click SOL Zap into one composable SPL vault token (20 coins in 1 Solana v0+ALT tx) + unstoppable 2-step redeem.",
        },
        {
          axis: "Communities & Creators",
          old: "Group chats hunt metas for free while influencers farm followers for exit liquidity.",
          ajey: "Launch a custom meta index in 1 click, share as a Solana Blink, and earn 60% of protocol fees transparently on-chain.",
        },
      ],
      cta: "Open Live Terminal",
      attribution: "Market intelligence powered by CoinGecko / GeckoTerminal · Risk gates & weights computed by AjeyMarkets",
    },
  },
  board: {
    eyebrow: "EP. 03 — THE RECEIPTS",
    title: "MEMES. ONE TICKER.",
    topTitle: "Biggest slices right now",
    porky: "Still memes. Still risky. Just less stupid.",
    cta: "See the full terminal",
    fine: "Live Solana meme index · Data provided by CoinGecko & Jupiter · Devnet vaults active in /app",
    unavailable: "Live prices are unavailable right now. Showing the published composition.",
  },
  hostsSection: {
    eyebrow: "EP. 04 — THE HOSTS",
    title: "MEET THE HOSTS",
    sub: "Live from Miami. Mostly.",
  },
  lore: {
    eyebrow: "EP. 05 — THE LORE",
    title: "NOBODY KNOWS WHERE THEY CAME FROM.",
    cards: [
      {
        stamps: ["MAR 13 2020 · 06:42", "MAR 13 2020 · 06:57"],
        caption: "Opposite ends of Miami. No memory. No ID. Just vibes.",
        alts: [
          "Django waking up confused on a bench on an empty Ocean Drive at sunrise, a face mask on the ground.",
          "Porky sitting up dazed on a pastel lifeguard tower at sunrise, his cap upside down in the sand.",
        ],
      },
      {
        stamps: ["NOV 2021 · 03:14"],
        caption: "9-to-5 coders. Night-shift degens.",
        alts: ["Django grinning at a green chart and Porky unimpressed at a red one, side by side at a cluttered desk at night."],
      },
      {
        stamps: ["TODAY"],
        caption: "…they sort of made it.",
        alts: ["Django and Porky lounging by the pool with podcast mics, laptops and cigars on a sunny day in Miami."],
      },
    ],
  },
  sendoff: {
    title: "STOP PICKING. START OWNING.",
    primary: "Enter the app",
    x: "Follow the pod on X",
    imageAlt: "Django driving a white 1980s convertible across a Miami causeway at sunset while Porky raises a martini.",
  },
  footer: {
    disclaimer:
      "AjeyMarkets v2 vaults are live on Solana Devnet with real-time Mainnet market intelligence provided by CoinGecko / GeckoTerminal; risk scores, caps, and weights are computed by AjeyMarkets. Mainnet custody deposits remain disabled pending audit. Memecoins are extremely risky. Nothing here is financial advice.",
    rights: "© 2026 AjeyMarkets",
  },
};
