import { NextRequest, NextResponse } from "next/server";
import { enforceRateLimit } from "@/lib/server/rate-limit";
import { getCheckoutConfigServer } from "@/lib/server/cart";
import { errorResponse, requestIdFor } from "@/lib/server/http";

export const dynamic = "force-dynamic";

/**
 * GET /api/checkout/config
 * Runtime checkout/COD config (fees, cap, SLA, mock mode) for the checkout UI.
 */
export async function GET(req: NextRequest) {
  const limited = await enforceRateLimit(req, "checkout_config", 120);
  if (limited) return limited;

  try {
    const config = await getCheckoutConfigServer();
    return NextResponse.json(config, {
      headers: { "Cache-Control": "private, max-age=30" },
    });
  } catch (error) {
    console.error("[api/checkout/config] failed", error);
    return errorResponse(
      "SERVICE_UNAVAILABLE",
      "Checkout is temporarily unavailable. Please try again.",
      { requestId: requestIdFor(req) }
    );
  }
}
