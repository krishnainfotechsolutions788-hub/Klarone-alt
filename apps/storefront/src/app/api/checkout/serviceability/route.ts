import { NextRequest } from "next/server";
import { enforceRateLimit } from "@/lib/server/rate-limit";
import {
  errorResponse,
  proxyInternal,
  readJsonObject,
  requestIdFor,
} from "@/lib/server/http";
import { fetchStoreCart, getCartId } from "@/lib/server/cart";
import { isValidPincode } from "@klarone/shared";

export const dynamic = "force-dynamic";

/**
 * POST /api/checkout/serviceability
 * Proxies pincode serviceability + COD eligibility. Rate-limited 30/min per IP.
 */
export async function POST(req: NextRequest) {
  const limited = await enforceRateLimit(req, "serviceability", 30);
  if (limited) return limited;

  const body = await readJsonObject(req);
  const pincode = typeof body?.pincode === "string" ? body.pincode.trim() : "";
  if (!isValidPincode(pincode)) {
    return errorResponse("VALIDATION_ERROR", "Enter a valid 6-digit Indian pincode.", {
      requestId: requestIdFor(req),
      details: { field: "pincode" },
    });
  }

  let orderValuePaise: number | undefined;
  if (body?.order_value_paise !== undefined && body?.order_value_paise !== null) {
    const value = Number(body.order_value_paise);
    if (!Number.isFinite(value) || value < 0) {
      return errorResponse(
        "VALIDATION_ERROR",
        "order_value_paise must be a positive integer.",
        { requestId: requestIdFor(req), details: { field: "order_value_paise" } }
      );
    }
    orderValuePaise = Math.round(value);
  }

  let cartId = getCartId(req);
  if (cartId) {
    // Ignore stale/completed cart cookies so the widget still works cleanly.
    try {
      const cart = await fetchStoreCart(cartId);
      if (!cart || cart.completed_at) cartId = null;
    } catch {
      cartId = null;
    }
  }

  return proxyInternal(req, "/store/shipping/serviceability", {
    method: "POST",
    body: {
      pincode,
      ...(cartId ? { cart_id: cartId } : {}),
      ...(orderValuePaise !== undefined ? { order_value_paise: orderValuePaise } : {}),
    },
  });
}
