import { NextRequest } from "next/server";
import { enforceRateLimit } from "@/lib/server/rate-limit";
import {
  errorResponse,
  proxyInternal,
  readJsonObject,
  requestIdFor,
} from "@/lib/server/http";

export const dynamic = "force-dynamic";

/**
 * POST /api/checkout/mock/pay
 * Local/staging-only mock Razorpay outcome (backend returns 404 when real keys
 * are configured). Never available in production mock-disabled mode.
 */
export async function POST(req: NextRequest) {
  const limited = await enforceRateLimit(req, "checkout_mock_pay", 30);
  if (limited) return limited;

  const body = await readJsonObject(req);
  const sessionId =
    typeof body?.checkout_session_id === "string"
      ? body.checkout_session_id.trim()
      : "";
  if (!sessionId) {
    return errorResponse("VALIDATION_ERROR", "checkout_session_id is required.", {
      requestId: requestIdFor(req),
      details: { field: "checkout_session_id" },
    });
  }
  const outcome = body?.outcome === "failure" ? "failure" : "success";

  return proxyInternal(req, "/store/checkout/mock/pay", {
    method: "POST",
    body: { checkout_session_id: sessionId, outcome },
    timeoutMs: 60000,
  });
}
