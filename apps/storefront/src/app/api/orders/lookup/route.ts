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
 * POST /api/orders/lookup
 * Guest order access by order ID (or numeric order number) + email.
 * Rate-limited 10/min per IP; generic `404 NOT_FOUND` for wrong email/missing.
 */
export async function POST(req: NextRequest) {
  const limited = await enforceRateLimit(req, "order_lookup", 10);
  if (limited) return limited;

  const body = await readJsonObject(req);
  const orderId =
    typeof body?.order_id === "string" || typeof body?.order_id === "number"
      ? String(body.order_id).trim()
      : "";
  const email =
    typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";

  if (!orderId || !email) {
    return errorResponse(
      "VALIDATION_ERROR",
      "Enter your order number and the email used at checkout.",
      {
        requestId: requestIdFor(req),
        details: { fields: ["order_id", "email"] },
      }
    );
  }

  return proxyInternal(req, "/store/orders/lookup", {
    method: "POST",
    body: { order_id: orderId, email },
  });
}
