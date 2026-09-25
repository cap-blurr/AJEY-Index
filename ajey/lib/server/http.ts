import { NextRequest, NextResponse } from "next/server";
// Best-effort per-isolate defense. For paid/high-volume RPC use Vercel Firewall
// or an external distributed limiter as documented in the operations guide.
const buckets = new Map<string, { count: number; reset: number }>();
export function requestGuard(req: NextRequest, max = 60) {
  const origin = req.headers.get("origin");
  if (origin && origin !== req.nextUrl.origin)
    return NextResponse.json(
      { error: "Cross-origin request rejected." },
      { status: 403 },
    );
  const now = Date.now(),
    ip = req.headers.get("x-forwarded-for")?.split(",")[0] ?? "unknown";
  const key = `${req.nextUrl.pathname}:${ip}`;
  const b = buckets.get(key);
  if (b && b.reset > now) {
    if (b.count >= max)
      return NextResponse.json(
        { error: "Too many requests. Retry shortly." },
        { status: 429, headers: { "Retry-After": "60" } },
      );
    b.count++;
  } else {
    if (buckets.size > 5000) buckets.clear();
    buckets.set(key, { count: 1, reset: now + 60000 });
  }
  return null;
}
export async function boundedJson(req: NextRequest, limit = 20000) {
  if (Number(req.headers.get("content-length") ?? 0) > limit)
    throw new Error("Request too large");
  if (!req.body) throw new Error("Missing request body");
  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > limit) {
        await reader.cancel();
        throw new Error("Request too large");
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.length;
  }
  return JSON.parse(new TextDecoder().decode(bytes)) as unknown;
}
