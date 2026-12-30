import { NextRequest } from "next/server";
import { respondWithError } from "@/lib/server/errors";
import { proxyInternal } from "@/lib/server/http";
import { enforceRateLimit } from "@/lib/server/rate-limit";
import { authHeaders } from "@/lib/server/auth";
import { requireSessionToken } from "@/lib/server/session";

export const dynamic = "force-dynamic";

interface OrderRouteContext {
  params: Promise<{ orderId: string }>;
}

/**
 * GET /api/account/orders/:orderId/invoice
 * Returns `{ invoice_number, issued_at, url, expires_at }` with a short-lived
 * signed R2 URL for the GST invoice PDF.
 */
export async function GET(req: NextRequest, context: OrderRouteContext) {
  const limited = await enforceRateLimit(req, "order_invoice", 60);
  if (limited) return limited;
  try {
    const token = requireSessionToken(req);
    const { orderId } = await context.params;
    return proxyInternal(
      req,
      `/store/orders/${encodeURIComponent(orderId.trim())}/invoice`,
      { headers: authHeaders(token) }
    );
  } catch (error) {
    return respondWithError(req, error, "We couldn't load your invoice. Please try again.");
  }
}
