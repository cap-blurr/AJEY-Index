import { NextRequest } from "next/server";
import { renderVaultOgResponse } from "@/lib/og/render-vault-card";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  return renderVaultOgResponse(id);
}
