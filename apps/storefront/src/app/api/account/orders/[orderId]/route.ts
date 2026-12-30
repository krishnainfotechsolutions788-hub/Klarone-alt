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

/** GET /api/account/orders/:orderId — one order with request status + actions. */
export async function GET(req: NextRequest, context: OrderRouteContext) {
  const limited = await enforceRateLimit(req, "account_order", 120);
  if (limited) return limited;
  try {
    const token = requireSessionToken(req);
    const { orderId } = await context.params;
    return proxyInternal(
      req,
      `/store/account/orders/${encodeURIComponent(orderId.trim())}`,
      { headers: authHeaders(token) }
    );
  } catch (error) {
    return respondWithError(req, error, "We couldn't load that order. Please try again.");
  }
}
