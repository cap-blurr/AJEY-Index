import { normalizeTokens } from "./engine.ts";
export async function fetchUniverse() {
  const response = await fetch(
    "https://api.jup.ag/tokens/v2/tag?query=verified",
    {
      headers: process.env.JUPITER_API_KEY
        ? { "x-api-key": process.env.JUPITER_API_KEY }
        : {},
      signal: AbortSignal.timeout(15_000),
      cache: "no-store",
    },
  );
  if (!response.ok)
    throw new Error(
      `Jupiter token discovery unavailable (${response.status}).`,
    );
  const tokens = normalizeTokens(await response.json());
  if (tokens.length < 1000) throw new Error("Jupiter universe is incomplete.");
  return tokens;
}
