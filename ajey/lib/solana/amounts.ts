export const U64_MAX = 18446744073709551615n;
export function parseUnits(text: string, decimals = 6): bigint {
  if (
    !Number.isInteger(decimals) ||
    decimals < 0 ||
    decimals > 18 ||
    !/^\d+(\.\d+)?$/.test(text)
  )
    throw new Error("Enter a valid positive amount.");
  const [whole, fraction = ""] = text.split(".");
  if (fraction.length > decimals)
    throw new Error(`Use at most ${decimals} decimal places.`);
  const raw =
    BigInt(whole) * 10n ** BigInt(decimals) +
    BigInt(fraction.padEnd(decimals, "0") || "0");
  if (raw <= 0n || raw > U64_MAX)
    throw new Error("Amount is outside the supported range.");
  return raw;
}
export function formatUnits(raw: bigint, decimals = 6): string {
  const sign = raw < 0n ? "-" : "";
  const n = raw < 0n ? -raw : raw;
  const scale = 10n ** BigInt(decimals);
  const f = (n % scale).toString().padStart(decimals, "0").replace(/0+$/, "");
  return `${sign}${n / scale}${f ? "." + f : ""}`;
}
export function ceilDiv(n: bigint, d: bigint) {
  if (n < 0n || d <= 0n) throw new Error("Invalid arithmetic");
  return (n + d - 1n) / d;
}
export function debtAmount(shares: bigint, debt: bigint, totalShares: bigint) {
  return shares === 0n ? 0n : ceilDiv(shares * debt, totalShares);
}
export function healthFactor(collateral: bigint, price: bigint, debt: bigint) {
  if (!debt) return null;
  return Number((collateral * price * 5000n) / 1000000n / debt) / 10000;
}
