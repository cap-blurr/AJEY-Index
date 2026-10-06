"use client";
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { readLandingPayload, type LandingFeed } from "@/lib/landing/market-feed";

export type MarketStatus = "snapshot" | "live" | "unavailable";
type LiveMarket = { feed: LandingFeed; status: MarketStatus };

const LiveMarketContext = createContext<LiveMarket | null>(null);

export function LiveMarketProvider({ initial, children }: { initial: LandingFeed; children: ReactNode }) {
  const [market, setMarket] = useState<LiveMarket>({ feed: initial, status: "snapshot" });
  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/landing", { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error(`landing ${response.status}`);
        const { feed, live } = readLandingPayload(await response.json(), initial);
        setMarket({ feed, status: live ? "live" : "unavailable" });
      })
      .catch(() => {
        if (!controller.signal.aborted) setMarket((m) => ({ ...m, status: "unavailable" }));
      });
    return () => controller.abort();
  }, [initial]);
  return <LiveMarketContext.Provider value={market}>{children}</LiveMarketContext.Provider>;
}

export function useLiveMarket(): LiveMarket {
  const market = useContext(LiveMarketContext);
  if (!market) throw new Error("useLiveMarket must be used inside LiveMarketProvider");
  return market;
}
