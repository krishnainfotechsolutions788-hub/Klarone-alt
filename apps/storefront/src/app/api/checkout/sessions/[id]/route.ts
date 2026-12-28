import { NextRequest } from "next/server";
import { enforceRateLimit } from "@/lib/server/rate-limit";
import { proxyInternal, requestIdFor, errorResponse } from "@/lib/server/http";

export const dynamic = "force-dynamic";

interface RouteContext {
  params: Promise<{ id: string }>;
}

/**
 * GET /api/checkout/sessions/:id
 * Status polling for the pending-payment page.
 */
export async function GET(req: NextRequest, context: RouteContext) {
  const limited = await enforceRateLimit(req, "checkout_status", 120);
  if (limited) return limited;

  const { id } = await context.params;
  const sessionId = id.trim();
  if (!sessionId) {
    return errorResponse("VALIDATION_ERROR", "Checkout session id is required.", {
      requestId: requestIdFor(req),
    });
  }

  return proxyInternal(
    req,
    `/store/checkout/sessions/${encodeURIComponent(sessionId)}`
  );
}
