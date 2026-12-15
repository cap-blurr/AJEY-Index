import { ImageResponse } from "next/og";
import { NextRequest } from "next/server";
import { resolveLiveVaultPreview } from "@/lib/og/vault-preview";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  const preview = await resolveLiveVaultPreview(id);

  const visibleCoins = preview.constituentSymbols.slice(0, 7);
  const extraCount = Math.max(0, preview.constituentCount - visibleCoins.length);
  const retPositive = (preview.return24hPct ?? 0) >= 0;

  return new ImageResponse(
    (
      <div
        style={{
          width: "1200px",
          height: "630px",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: "52px 64px",
          backgroundColor: "#0d0420",
          backgroundImage:
            "radial-gradient(circle at 88% 12%, rgba(255, 46, 136, 0.34), transparent 52%), radial-gradient(circle at 12% 88%, rgba(0, 229, 255, 0.24), transparent 52%)",
          color: "#fff4fb",
          fontFamily: "sans-serif",
          border: "2px solid rgba(255, 46, 136, 0.45)",
        }}
      >
        {/* Top Brand Row */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            width: "100%",
          }}
        >
          <div style={{ display: "flex", alignItems: "baseline", gap: "10px" }}>
            <span
              style={{
                fontSize: "40px",
                fontWeight: 900,
                letterSpacing: "-0.02em",
                color: "#a6e1ff",
              }}
            >
              AJEY
            </span>
            <span
              style={{
                fontSize: "38px",
                fontWeight: 800,
                color: "#ff2e88",
              }}
            >
              Markets
            </span>
          </div>

          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: "12px",
              padding: "10px 20px",
              borderRadius: "999px",
              backgroundColor: "rgba(0, 229, 255, 0.14)",
              border: "1px solid rgba(0, 229, 255, 0.55)",
              color: "#00e5ff",
              fontSize: "20px",
              fontWeight: 700,
              letterSpacing: "0.06em",
            }}
          >
            {preview.vibeBadge}
          </div>
        </div>

        {/* Center Hero Title + Ticker + Tagline */}
        <div style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
          <div style={{ display: "flex", alignItems: "center", gap: "20px", flexWrap: "wrap" }}>
            <span
              style={{
                fontSize: preview.name.length > 22 ? "58px" : "68px",
                fontWeight: 900,
                lineHeight: 1.05,
                letterSpacing: "-0.02em",
                color: "#fff4fb",
              }}
            >
              {preview.name}
            </span>
            <span
              style={{
                padding: "10px 22px",
                borderRadius: "14px",
                backgroundColor: "rgba(255, 46, 136, 0.22)",
                border: "2px solid #ff2e88",
                color: "#ff86cf",
                fontSize: "34px",
                fontWeight: 800,
              }}
            >
              ${preview.symbol}
            </span>
          </div>

          <div
            style={{
              fontSize: "26px",
              lineHeight: 1.38,
              color: "rgba(255, 244, 251, 0.78)",
              maxWidth: "980px",
            }}
          >
            {preview.tagline}
          </div>

          {/* Constituent Meme Chips */}
          <div style={{ display: "flex", alignItems: "center", gap: "12px", flexWrap: "wrap", marginTop: "6px" }}>
            {visibleCoins.map((sym) => (
              <span
                key={sym}
                style={{
                  padding: "8px 16px",
                  borderRadius: "10px",
                  backgroundColor: "rgba(26, 8, 56, 0.92)",
                  border: "1px solid rgba(185, 140, 255, 0.38)",
                  color: "#fff4fb",
                  fontSize: "21px",
                  fontWeight: 700,
                }}
              >
                {sym}
              </span>
            ))}
            {extraCount > 0 && (
              <span
                style={{
                  padding: "8px 16px",
                  borderRadius: "10px",
                  backgroundColor: "rgba(0, 229, 255, 0.14)",
                  border: "1px solid rgba(0, 229, 255, 0.4)",
                  color: "#00e5ff",
                  fontSize: "21px",
                  fontWeight: 700,
                }}
              >
                +{extraCount} more
              </span>
            )}
          </div>
        </div>

        {/* Bottom Stats Bar */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            padding: "22px 28px",
            borderRadius: "18px",
            backgroundColor: "rgba(21, 7, 48, 0.92)",
            border: "1px solid rgba(185, 140, 255, 0.3)",
          }}
        >
          <div style={{ display: "flex", gap: "48px" }}>
            {preview.navPerShareUsd !== null && (
              <div style={{ display: "flex", flexDirection: "column", gap: "4px" }}>
                <span style={{ fontSize: "17px", color: "#a996b4", textTransform: "uppercase" }}>
                  Share Price
                </span>
                <span style={{ fontSize: "32px", fontWeight: 800, color: "#fff4fb" }}>
                  ${preview.navPerShareUsd.toFixed(4)}
                </span>
              </div>
            )}

            {preview.return24hPct !== null && (
              <div style={{ display: "flex", flexDirection: "column", gap: "4px" }}>
                <span style={{ fontSize: "17px", color: "#a996b4", textTransform: "uppercase" }}>
                  24h Return
                </span>
                <span
                  style={{
                    fontSize: "32px",
                    fontWeight: 800,
                    color: retPositive ? "#19d27c" : "#ff3b5c",
                  }}
                >
                  {retPositive ? "+" : ""}
                  {preview.return24hPct.toFixed(2)}%
                </span>
              </div>
            )}

            <div style={{ display: "flex", flexDirection: "column", gap: "4px" }}>
              <span style={{ fontSize: "17px", color: "#a996b4", textTransform: "uppercase" }}>
                Basket Size
              </span>
              <span style={{ fontSize: "32px", fontWeight: 800, color: "#00e5ff" }}>
                {preview.constituentCount} Solana Memes
              </span>
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: "4px" }}>
              <span style={{ fontSize: "17px", color: "#a996b4", textTransform: "uppercase" }}>
                Fee Economics
              </span>
              <span style={{ fontSize: "30px", fontWeight: 800, color: "#19d27c" }}>
                {preview.creatorFeeSplitLabel}
              </span>
            </div>
          </div>

          <div
            style={{
              padding: "14px 26px",
              borderRadius: "999px",
              backgroundColor: "#ff2e88",
              color: "#ffffff",
              fontSize: "22px",
              fontWeight: 800,
            }}
          >
            Zap SOL →
          </div>
        </div>
      </div>
    ),
    {
      width: 1200,
      height: 630,
      headers: {
        "Cache-Control": "public, max-age=60, s-maxage=120, stale-while-revalidate=300",
      },
    },
  );
}
