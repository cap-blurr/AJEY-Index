import Coingecko from "@coingecko/coingecko-typescript";

if (typeof window !== "undefined") {
  throw new Error("lib/coingecko/client.ts is server-only.");
}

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

/**
 * Single reusable @coingecko/coingecko-typescript Pro SDK client
 * with built-in exponential retry (`maxRetries: 2`).
 */
export function getCoinGeckoSdk(): Coingecko {
  const key = getApiKeyOrThrow();
  const fingerprint = `${key.length}:${key.slice(0, 4)}`;
  if (!sdkInstance || sdkKeyHash !== fingerprint) {
    sdkInstance = new Coingecko({
      proAPIKey: key,
      environment: "pro",
      maxRetries: 2,
      timeout: DEFAULT_TIMEOUT_MS,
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
const inflight = new Map<
  string,
  Promise<{ data: unknown; fetchedAt: string; status: number }>
>();

function buildCacheKey(
  endpoint: string,
  params?: Record<string, string | number | boolean | undefined>,
): {
  key: string;
  normalizedEndpoint: string;
  cleanParams: Record<string, string | number | boolean | undefined> | undefined;
} {
  const normalizedEndpoint = endpoint.startsWith("/") ? endpoint : `/${endpoint}`;
  const cleanParams: Record<string, string | number | boolean | undefined> = {};
  const parts: string[] = [];
  if (params) {
    for (const k of Object.keys(params).sort()) {
      const v = params[k];
      if (v !== undefined && v !== null && v !== "") {
        cleanParams[k] = v;
        parts.push(`${k}=${String(v)}`);
      }
    }
  }
  const qs = parts.length ? `?${parts.join("&")}` : "";
  return {
    key: `${normalizedEndpoint}${qs}`,
    normalizedEndpoint,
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

function mapSdkError(err: unknown): never {
  if (err instanceof CoinGeckoConfigError || err instanceof CoinGeckoUpstreamError) {
    throw err;
  }
  if (err instanceof Coingecko.RateLimitError) {
    throw new CoinGeckoUpstreamError(429, "CoinGecko rate limit reached (HTTP 429).");
  }
  if (err instanceof Coingecko.NotFoundError) {
    throw new CoinGeckoUpstreamError(404, "CoinGecko resource not found (HTTP 404).");
  }
  if (err instanceof Coingecko.AuthenticationError) {
    throw new CoinGeckoUpstreamError(401, "CoinGecko API key authentication failed (HTTP 401).");
  }
  if (err instanceof Coingecko.PermissionDeniedError) {
    throw new CoinGeckoUpstreamError(403, "CoinGecko plan permission denied (HTTP 403).");
  }
  if (err instanceof Coingecko.APIConnectionTimeoutError) {
    throw new CoinGeckoUpstreamError(504, "CoinGecko SDK request timed out.");
  }
  if (err instanceof Coingecko.APIError) {
    const status = typeof err.status === "number" ? err.status : 502;
    throw new CoinGeckoUpstreamError(
      status,
      `CoinGecko SDK APIError (HTTP ${status}): ${err.message}`,
    );
  }
  throw err;
}

export async function cgSdkCall<T>(
  endpoint: string,
  invoke: (sdk: Coingecko, requestOpts: { timeout: number; maxRetries?: number }) => Promise<T>,
  opts: {
    params?: Record<string, string | number | boolean | undefined>;
    ttlMs?: number;
    source?: ApiSource;
    plan?: ApiPlan;
    timeoutMs?: number;
    maxRetries?: number;
  } = {},
): Promise<{ data: T; trace: ApiTrace }> {
  const sdk = getCoinGeckoSdk();
  const ttlMs = opts.ttlMs ?? DEFAULT_TTL_MS;
  const timeoutMs = opts.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const source: ApiSource =
    opts.source ?? (endpoint.startsWith("/onchain") ? "geckoterminal" : "coingecko");
  const plan: ApiPlan = opts.plan ?? "All";

  const { key, normalizedEndpoint, cleanParams } = buildCacheKey(endpoint, opts.params);
  const now = Date.now();

  if (ttlMs > 0) {
    const hit = cache.get(key) as CacheEntry<T> | undefined;
    if (hit && hit.expiresAt > now) {
      return {
        data: hit.data,
        trace: {
          endpoint: normalizedEndpoint,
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

  let pending = inflight.get(key);
  if (!pending) {
    pending = (async () => {
      try {
        const reqOpts =
          opts.maxRetries !== undefined
            ? { timeout: timeoutMs, maxRetries: opts.maxRetries }
            : { timeout: timeoutMs };
        const json = await invoke(sdk, reqOpts);
        const fetchedAt = new Date().toISOString();
        const status = 200;
        if (ttlMs > 0) {
          setBoundedCache(key, {
            data: json,
            expiresAt: Date.now() + ttlMs,
            fetchedAt,
            status,
          });
        }
        return { data: json, fetchedAt, status };
      } catch (err) {
        mapSdkError(err);
      }
    })();
    inflight.set(key, pending);
  }

  try {
    const result = await pending;
    return {
      data: result.data as T,
      trace: {
        endpoint: normalizedEndpoint,
        params: cleanParams,
        source,
        plan,
        cached: false,
        fetchedAt: result.fetchedAt,
        status: result.status,
      },
    };
  } finally {
    inflight.delete(key);
  }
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
  const normalizedPath = path.startsWith("/") ? path : `/${path}`;
  return cgSdkCall<T>(
    normalizedPath,
    (sdk, reqOpts) =>
      sdk.get<T>(normalizedPath, {
        query: opts.params,
        ...reqOpts,
      }),
    opts,
  );
}
