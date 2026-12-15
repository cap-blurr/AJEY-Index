import { NextResponse } from "next/server";

const ACTION_CORS_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET,POST,PUT,OPTIONS",
  "Access-Control-Allow-Headers":
    "Content-Type, Authorization, Content-Encoding, Accept-Encoding, X-Action-Version, X-Blockchain-Ids",
  "Access-Control-Expose-Headers": "X-Action-Version, X-Blockchain-Ids",
  "X-Action-Version": "2.2.1",
  "X-Blockchain-Ids": "solana:EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG",
};

export async function GET() {
  return NextResponse.json(
    {
      rules: [
        {
          pathPattern: "/zap/*",
          apiPath: "/api/actions/basket/*",
        },
        {
          pathPattern: "/app/vaults/*",
          apiPath: "/api/actions/basket/*",
        },
        {
          pathPattern: "/baskets/*",
          apiPath: "/api/actions/basket/*",
        },
        {
          pathPattern: "/api/actions/**",
          apiPath: "/api/actions/**",
        },
      ],
    },
    { headers: ACTION_CORS_HEADERS },
  );
}

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: ACTION_CORS_HEADERS });
}
