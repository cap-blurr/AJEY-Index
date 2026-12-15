import { NextRequest } from "next/server";
import { isCoinGeckoConfigured } from "@/lib/coingecko/client";
import { fetchOnchainTokenPrices } from "@/lib/coingecko/endpoints";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 25;

const SOLANA_MINT_RE = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const STREAM_WINDOW_MS = 21_000;

/**
 * Server-side CoinGecko Pro WebSocket bridge (`OnchainSimpleTokenPrice` channel `G1`)
 * streamed to the browser via Server-Sent Events so `COINGECKO_API_KEY` stays 100% private.
 * Automatically falls back to live SDK snapshot ticks if WebSocket cannot connect.
 */
export async function GET(req: NextRequest) {
  if (!isCoinGeckoConfigured()) {
    return new Response(JSON.stringify({ error: "COINGECKO_API_KEY not configured" }), {
      status: 503,
      headers: { "Content-Type": "application/json" },
    });
  }

  const rawMints = (req.nextUrl.searchParams.get("mints") ?? "")
    .split(",")
    .map((m) => m.trim())
    .filter((m) => SOLANA_MINT_RE.test(m));
  const mints = Array.from(new Set(rawMints)).slice(0, 20);

  if (mints.length === 0) {
    return new Response(JSON.stringify({ error: "Provide 1-20 Solana mints in ?mints=" }), {
      status: 400,
      headers: { "Content-Type": "application/json" },
    });
  }

  const apiKey = process.env.COINGECKO_API_KEY!.trim();
  const encoder = new TextEncoder();

  const stream = new ReadableStream({
    start(controller) {
      let closed = false;
      let ws: WebSocket | null = null;
      let pollTimer: ReturnType<typeof setInterval> | null = null;
      let closeTimer: ReturnType<typeof setTimeout> | null = null;
      let receivedWsTick = false;

      const sendEvent = (event: string, payload: unknown) => {
        if (closed) return;
        try {
          controller.enqueue(
            encoder.encode(`event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`),
          );
        } catch {
          cleanup();
        }
      };

      const cleanup = () => {
        if (closed) return;
        closed = true;
        if (pollTimer) clearInterval(pollTimer);
        if (closeTimer) clearTimeout(closeTimer);
        try {
          if (ws && (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING)) {
            ws.close();
          }
        } catch {
          // ignore close errors
        }
        try {
          controller.close();
        } catch {
          // already closed
        }
      };

      req.signal.addEventListener("abort", cleanup);

      // Keep serverless execution cleanly bounded; browser EventSource auto-reconnects seamlessly.
      closeTimer = setTimeout(() => {
        sendEvent("status", { mode: receivedWsTick ? "ws" : "sdk", reconnecting: true });
        cleanup();
      }, STREAM_WINDOW_MS);

      const startSdkFallback = async () => {
        const pushSnapshot = async () => {
          if (closed || receivedWsTick) return;
          try {
            const { prices } = await fetchOnchainTokenPrices(mints);
            for (const [mint, row] of Object.entries(prices)) {
              if (row.priceUsd !== null) {
                sendEvent("tick", {
                  source: "sdk",
                  mint,
                  priceUsd: row.priceUsd,
                  change24hPct: row.priceChange24hPct,
                  ts: Math.floor(Date.now() / 1000),
                });
              }
            }
          } catch {
            // non-fatal
          }
        };
        await pushSnapshot();
        if (!closed && !receivedWsTick) {
          pollTimer = setInterval(() => void pushSnapshot(), 6_000);
        }
      };

      const WsCtor = globalThis.WebSocket;
      if (typeof WsCtor === "function") {
        try {
          const wsUrl = `wss://stream.coingecko.com/v1?x_cg_pro_api_key=${encodeURIComponent(apiKey)}`;
          ws = new WsCtor(wsUrl);
          const channelId = JSON.stringify({ channel: "OnchainSimpleTokenPrice" });

          ws.addEventListener("open", () => {
            sendEvent("status", { mode: "ws", channel: "OnchainSimpleTokenPrice (G1)" });
            ws?.send(
              JSON.stringify({
                command: "subscribe",
                identifier: channelId,
              }),
            );
          });

          ws.addEventListener("message", (evt) => {
            if (closed) return;
            try {
              const msg = JSON.parse(String(evt.data)) as Record<string, unknown>;
              if (msg.type === "confirm_subscription") {
                ws?.send(
                  JSON.stringify({
                    command: "message",
                    identifier: channelId,
                    data: JSON.stringify({
                      "network_id:token_addresses": mints.map((m) => `solana:${m}`),
                      action: "set_tokens",
                    }),
                  }),
                );
                return;
              }
              if (msg.c === "G1" && typeof msg.ta === "string" && typeof msg.p === "number") {
                receivedWsTick = true;
                if (pollTimer) {
                  clearInterval(pollTimer);
                  pollTimer = null;
                }
                sendEvent("tick", {
                  source: "ws",
                  channel: "G1",
                  mint: msg.ta,
                  priceUsd: msg.p,
                  change24hPct: typeof msg.pp === "number" ? msg.pp : null,
                  reserveUsd: typeof msg.r === "number" ? msg.r : null,
                  totalReserveUsd: typeof msg.tr === "number" ? msg.tr : null,
                  ts: typeof msg.t === "number" ? msg.t : Math.floor(Date.now() / 1000),
                });
              }
            } catch {
              // ignore non-JSON ping/keepalive frames
            }
          });

          ws.addEventListener("error", () => {
            if (!receivedWsTick) void startSdkFallback();
          });

          ws.addEventListener("close", () => {
            if (!closed && !receivedWsTick) void startSdkFallback();
          });

          // If no G1 tick arrives within 3s (e.g. quiet devnet/low-vol coin), seed via SDK immediately.
          setTimeout(() => {
            if (!closed && !receivedWsTick) {
              void startSdkFallback();
            }
          }, 3_000);
        } catch {
          void startSdkFallback();
        }
      } else {
        void startSdkFallback();
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
