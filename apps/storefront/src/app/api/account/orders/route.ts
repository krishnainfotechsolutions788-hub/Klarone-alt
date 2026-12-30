import { NextRequest } from "next/server";
import { proxyInternal } from "@/lib/server/http";
import { enforceRateLimit } from "@/lib/server/rate-limit";
import { authHeaders } from "@/lib/server/auth";
import { requireSessionToken } from "@/lib/server/session";

export const dynamic = "force-dynamic";

/** GET /api/account/orders — signed-in customer's order history. */
export async function GET(req: NextRequest) {
  const limited = await enforceRateLimit(req, "account_orders", 120);
  if (limited) return limited;
  try {
    const token = requireSessionToken(req);
    return proxyInternal(req, "/store/account/orders", {
      headers: authHeaders(token),
    });
  } catch (error) {
    const { respondWithError } = await import("@/lib/server/errors");
    return respondWithError(req, error, "We couldn't load your orders. Please try again.");
  }
}
