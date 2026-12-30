import { NextRequest } from "next/server";
import { respondWithError } from "@/lib/server/errors";
import {
  errorResponse,
  proxyInternal,
  readJsonObject,
  requestIdFor,
} from "@/lib/server/http";
import { enforceRateLimit } from "@/lib/server/rate-limit";
import { getSessionToken } from "@/lib/server/session";

export const dynamic = "force-dynamic";

interface OrderRouteContext {
  params: Promise<{ orderId: string }>;
}

/**
 * POST /api/orders/:orderId/cancel-request
 * Guest cancellation request using the short-lived lookup token returned by
 * `POST /api/orders/lookup`, or a signed-in customer's session token.
 * Body `{ reason, notes? }` -> `201 { request_id, status: "requested" }`.
 */
export async function POST(req: NextRequest, context: OrderRouteContext) {
  const limited = await enforceRateLimit(req, "order_cancel_request", 10);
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
    const body = await readJsonObject(req);
    const reason =
      typeof body?.reason === "string" ? body.reason.trim().slice(0, 120) : "";
    if (!reason) {
      return errorResponse("VALIDATION_ERROR", "Please tell us why you want to cancel this order.", {
        requestId: requestIdFor(req),
        details: { field: "reason" },
      });
    }
    const notes =
      typeof body?.notes === "string" && body.notes.trim()
        ? body.notes.trim().slice(0, 1000)
        : undefined;
    return proxyInternal(
      req,
      `/store/orders/${encodeURIComponent(orderId.trim())}/cancel-request`,
      {
        method: "POST",
        headers: { Authorization: bearer },
        body: { reason, ...(notes ? { notes } : {}) },
      }
    );
  } catch (error) {
    return respondWithError(
      req,
      error,
      "We couldn't submit your cancellation request. Please try again."
    );
  }
}
