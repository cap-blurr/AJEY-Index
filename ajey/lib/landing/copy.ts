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
    name: "Django (former slave)",
    short: "Django (former slave)",
    role: "THE BULL",
    tag: "BULL",
    stats: [["HOPIUM", 99], ["PATIENCE", 12], ["CONVICTION", 100]],
    bio: "Woke up in Miami in 2020 with no memory and a strong feeling about dog coins. Has never once sold.",
    quote: "Number go up.",
    handle: social.django,
    imageAlt: "Django (former slave), an ape in a panama hat, gold aviators and a green bull-print shirt, standing with his hands in his pockets.",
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
    description: "The whole Solana meme market in one index. Hosted by Django (former slave) and Porky, live from Miami.",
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
    imageAlt: "Django (former slave) the ape and Porky the pig recording their podcast in deck chairs by an infinity pool at sunset, with the Miami skyline behind them.",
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
    eyebrow: "So Django (former slave) had an idea…",
    title: "DON'T PICK ONE.",
    punch: "Buy the whole pool.",
    django: "What if we just bought… everything?",
    porky: "…that's actually not stupid.",
    imageAlt: "Django (former slave) cannonballing into an infinity pool filled with gold coins while Porky watches from a sun lounger, unimpressed.",
  },
  how: {
    eyebrow: "EP. 02 — THE PLAN",
    title: "HOW IT WORKS",
    pick: {
      title: "Pick an index",
      text: "AJ 500 for the whole market. The Culture 20 for the icons. Next Up for the fresh graduates.",
    },
    hold: {
      title: "Hold one token",
      text: "One token. A slice of every meme inside.",
      badge: "COMING SOON",
      porky: "Token's not live yet. Relax.",
    },
    rules: {
      title: "Rules do the rebalancing",
      text: "Dead coins out. New runners in. Every month.",
      note: "Illustration — not real coins.",
    },
    porky: "No vibes. Just rules. Fine.",
  },
  board: {
    eyebrow: "EP. 03 — THE RECEIPTS",
    title: "MEMES. ONE TICKER.",
    topTitle: "Biggest slices right now",
    porky: "Still memes. Still risky. Just less stupid.",
    cta: "See the full AJ 500",
    fine: "Reference index · token not yet issued · prices from Jupiter",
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
          "Django (former slave) waking up confused on a bench on an empty Ocean Drive at sunrise, a face mask on the ground.",
          "Porky sitting up dazed on a pastel lifeguard tower at sunrise, his cap upside down in the sand.",
        ],
      },
      {
        stamps: ["NOV 2021 · 03:14"],
        caption: "9-to-5 coders. Night-shift degens.",
        alts: ["Django (former slave) grinning at a green chart and Porky unimpressed at a red one, side by side at a cluttered desk at night."],
      },
      {
        stamps: ["TODAY"],
        caption: "…they sort of made it.",
        alts: ["Django (former slave) and Porky lounging by the pool with podcast mics, laptops and cigars on a sunny day in Miami."],
      },
    ],
  },
  sendoff: {
    title: "STOP PICKING. START OWNING.",
    primary: "Enter the app",
    x: "Follow the pod on X",
    imageAlt: "Django (former slave) driving a white 1980s convertible across a Miami causeway at sunset while Porky raises a martini.",
  },
  footer: {
    disclaimer:
      "The AJ 500 is a published reference index. No token, vault or ETF has been issued yet and mainnet deposits are disabled. Memecoins are extremely risky. Nothing here is financial advice.",
    rights: "© 2026 AjeyMarkets",
  },
};
