import { NextRequest } from "next/server";
import { respondWithError } from "@/lib/server/errors";
import { errorResponse, proxyInternal, requestIdFor } from "@/lib/server/http";
import { enforceRateLimit } from "@/lib/server/rate-limit";
import { getSessionToken } from "@/lib/server/session";

export const dynamic = "force-dynamic";

interface OrderRouteContext {
  params: Promise<{ orderId: string }>;
}

/**
 * GET /api/orders/:orderId/invoice
 * Guest invoice link using the lookup token as `Authorization: Bearer <token>`,
 * or the signed-in customer's session token.
 */
export async function GET(req: NextRequest, context: OrderRouteContext) {
  const limited = await enforceRateLimit(req, "order_invoice", 30);
  if (limited) return limited;
  try {
    const authHeader = req.headers.get("authorization")?.trim();
    const bearer =
      authHeader && /^Bearer\s+/i.test(authHeader)
        ? authHeader
        : getSessionToken(req)
          ? `Bearer ${getSessionToken(req)}`
          : null;
    if (!bearer) {
      return errorResponse(
        "UNAUTHORIZED",
        "Look up your order again to get a fresh access link, or sign in to continue.",
        { requestId: requestIdFor(req) }
      );
    }
    const { orderId } = await context.params;
    return proxyInternal(
      req,
      `/store/orders/${encodeURIComponent(orderId.trim())}/invoice`,
      { headers: { Authorization: bearer } }
    );
  } catch (error) {
    return respondWithError(req, error, "We couldn't load your invoice. Please try again.");
  }
}
