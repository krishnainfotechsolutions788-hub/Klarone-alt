import { randomUUID } from "node:crypto";
import { NextRequest } from "next/server";
import { enforceRateLimit } from "@/lib/server/rate-limit";
import {
  errorResponse,
  proxyInternal,
  readJsonObject,
  requestIdFor,
} from "@/lib/server/http";
import { getCartId } from "@/lib/server/cart";

export const dynamic = "force-dynamic";

/**
 * POST /api/checkout/prepaid/order
 * Creates a Razorpay order + checkout session from server-side Medusa totals.
 * Rate-limited 10/min per IP. One checkout attempt per `Idempotency-Key`.
 */
export async function POST(req: NextRequest) {
  const limited = await enforceRateLimit(req, "checkout_order", 10);
  if (limited) return limited;

  const cartId = getCartId(req);
  if (!cartId) {
    return errorResponse("UNPROCESSABLE", "Your cart is empty.", {
      requestId: requestIdFor(req),
    });
  }

  const body = await readJsonObject(req);
  if (!body || !body.address || typeof body.address !== "object") {
    return errorResponse("VALIDATION_ERROR", "Delivery address is required.", {
      requestId: requestIdFor(req),
      details: { field: "address" },
    });
  }

  const incomingKey = req.headers.get("idempotency-key")?.trim();
  const idempotencyKey =
    incomingKey && incomingKey.length >= 8 && incomingKey.length <= 120
      ? incomingKey
      : randomUUID();

  return proxyInternal(req, "/store/checkout/prepaid/order", {
    method: "POST",
    body: { cart_id: cartId, address: body.address },
    headers: { "Idempotency-Key": idempotencyKey },
    timeoutMs: 120000,
  });
}
