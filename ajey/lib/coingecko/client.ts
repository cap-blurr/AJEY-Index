import Coingecko from "@coingecko/coingecko-typescript";

if (typeof window !== "undefined") {
  throw new Error("lib/coingecko/client.ts is server-only.");
}

export const COINGECKO_PRO_BASE = "https://pro-api.coingecko.com/api/v3";
const MAX_CACHE_ENTRIES = 500;
const DEFAULT_TTL_MS = 60_000;
const DEFAULT_TIMEOUT_MS = 12_000;

export type ApiSource = "coingecko" | "geckoterminal";
export type ApiPlan = "All" | "Analyst+";

export type ApiTrace = {
  endpoint: string;
  params?: Record<string, string | number | boolean | undefined>;
  source: ApiSource;
  plan: ApiPlan;
  cached: boolean;
  fetchedAt: string;
  status: number;
};

export class CoinGeckoConfigError extends Error {
  readonly status = 503;
  constructor(message = "COINGECKO_API_KEY is not configured on the server.") {
    super(message);
    this.name = "CoinGeckoConfigError";
  }
}

export class CoinGeckoUpstreamError extends Error {
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.name = "CoinGeckoUpstreamError";
    this.status = status;
  }
}

export function isCoinGeckoConfigured(): boolean {
  return Boolean(process.env.COINGECKO_API_KEY?.trim());
}

function getApiKeyOrThrow(): string {
  const key = process.env.COINGECKO_API_KEY?.trim();
  if (!key) {
    throw new CoinGeckoConfigError();
  }
  return key;
}

let sdkInstance: Coingecko | null = null;
let sdkKeyHash: string | null = null;

export function getCoinGeckoSdk(): Coingecko {
  const key = getApiKeyOrThrow();
  // Re-instantiate if the env key changed during tests or hot reloads without storing raw key in traces.
  const fingerprint = `${key.length}:${key.slice(0, 4)}`;
  if (!sdkInstance || sdkKeyHash !== fingerprint) {
    sdkInstance = new Coingecko({
      proAPIKey: key,
      environment: "pro",
    });
    sdkKeyHash = fingerprint;
  }
  return sdkInstance;
}

type CacheEntry<T> = {
  data: T;
  expiresAt: number;
  fetchedAt: string;
  status: number;
};

const cache = new Map<string, CacheEntry<unknown>>();
const inflight = new Map<string, Promise<{ data: unknown; fetchedAt: string; status: number }>>();

function buildUrl(
  path: string,
  params?: Record<string, string | number | boolean | undefined>,
): { url: string; cleanParams: Record<string, string | number | boolean | undefined> | undefined } {
  const normalizedPath = path.startsWith("/") ? path : `/${path}`;
  const url = new URL(`${COINGECKO_PRO_BASE}${normalizedPath}`);
  const cleanParams: Record<string, string | number | boolean | undefined> = {};
  if (params) {
    const keys = Object.keys(params).sort();
    for (const k of keys) {
      const v = params[k];
      if (v !== undefined && v !== null && v !== "") {
        url.searchParams.set(k, String(v));
        cleanParams[k] = v;
      }
    }
  }
  return {
    url: url.toString(),
    cleanParams: Object.keys(cleanParams).length ? cleanParams : undefined,
  };
}

function setBoundedCache<T>(key: string, entry: CacheEntry<T>): void {
  if (cache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = cache.keys().next().value;
    if (oldestKey !== undefined) {
      cache.delete(oldestKey);
    }
  }
  cache.set(key, entry);
}

async function fetchWithRetry(
  url: string,
  apiKey: string,
  timeoutMs: number,
): Promise<{ json: unknown; status: number }> {
  const attempts = [0, 450];
  let lastError: Error | null = null;

  for (let i = 0; i < attempts.length; i++) {
    if (attempts[i] > 0) {
      await new Promise((resolve) => setTimeout(resolve, attempts[i]));
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await fetch(url, {
        method: "GET",
        headers: {
          Accept: "application/json",
          "x-cg-pro-api-key": apiKey,
        },
        signal: controller.signal,
        cache: "no-store",
      });
      if ((response.status === 429 || response.status === 503) && i < attempts.length - 1) {
        lastError = new CoinGeckoUpstreamError(
          response.status,
          `CoinGecko transient HTTP ${response.status}`,
        );
        continue;
      }
      if (!response.ok) {
        throw new CoinGeckoUpstreamError(
          response.status,
          `CoinGecko request failed with HTTP ${response.status}`,
        );
      }
      const json = (await response.json()) as unknown;
      return { json, status: response.status };
    } catch (error) {
      if (error instanceof CoinGeckoUpstreamError) {
        throw error;
      }
      const message =
        error instanceof Error && error.name === "AbortError"
          ? `CoinGecko request timed out after ${timeoutMs}ms`
          : "CoinGecko upstream request error";
      lastError = new CoinGeckoUpstreamError(502, message);
      if (i === attempts.length - 1) {
        throw lastError;
      }
    } finally {
      clearTimeout(timer);
    }
  }

  throw lastError ?? new CoinGeckoUpstreamError(502, "CoinGecko request failed");
}

export async function cgFetch<T>(
  path: string,
  opts: {
    params?: Record<string, string | number | boolean | undefined>;
    ttlMs?: number;
    source?: ApiSource;
    plan?: ApiPlan;
    timeoutMs?: number;
  } = {},
): Promise<{ data: T; trace: ApiTrace }> {
  const apiKey = getApiKeyOrThrow();
  const ttlMs = opts.ttlMs ?? DEFAULT_TTL_MS;
  const timeoutMs = opts.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const source: ApiSource =
    opts.source ?? (path.startsWith("/onchain") ? "geckoterminal" : "coingecko");
  const plan: ApiPlan = opts.plan ?? "All";

  const { url, cleanParams } = buildUrl(path, opts.params);
  const now = Date.now();

  if (ttlMs > 0) {
    const hit = cache.get(url) as CacheEntry<T> | undefined;
    if (hit && hit.expiresAt > now) {
      return {
        data: hit.data,
        trace: {
          endpoint: path.startsWith("/") ? path : `/${path}`,
          params: cleanParams,
          source,
          plan,
          cached: true,
          fetchedAt: hit.fetchedAt,
          status: hit.status,
        },
      };
    }
  }

  let pending = inflight.get(url);
  if (!pending) {
    pending = (async () => {
      const { json, status } = await fetchWithRetry(url, apiKey, timeoutMs);
      const fetchedAt = new Date().toISOString();
      if (ttlMs > 0) {
        setBoundedCache(url, {
          data: json,
          expiresAt: Date.now() + ttlMs,
          fetchedAt,
          status,
        });
      }
      return { data: json, fetchedAt, status };
    })();
    inflight.set(url, pending);
  }

  try {
    const result = await pending;
    return {
      data: result.data as T,
      trace: {
        endpoint: path.startsWith("/") ? path : `/${path}`,
        params: cleanParams,
        source,
        plan,
        cached: false,
        fetchedAt: result.fetchedAt,
        status: result.status,
      },
    };
  } finally {
    inflight.delete(url);
  }
}
