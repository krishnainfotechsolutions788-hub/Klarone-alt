import { NextRequest, NextResponse } from "next/server";
import { enforceRateLimit } from "@/lib/server/rate-limit";
import {
  cartRequest,
  getCartId,
  mapCartErrorStatus,
  normalizeCart,
} from "@/lib/server/cart";
import { errorResponse, readJsonObject, requestIdFor } from "@/lib/server/http";

export const dynamic = "force-dynamic";

function readPromoCode(body: Record<string, unknown> | null): string {
  return typeof body?.code === "string" ? body.code.trim() : "";
}

function promoError(req: NextRequest, status: number, message: string): NextResponse {
  return errorResponse(mapCartErrorStatus(status), message, {
    status: status === 400 ? 422 : status,
    requestId: requestIdFor(req),
  });
}

/**
 * POST /api/cart/promotions
 * Applies a Medusa promotion code to the guest cart.
 */
export async function POST(req: NextRequest) {
  const limited = await enforceRateLimit(req, "cart_promo", 20);
  if (limited) return limited;

  const cartId = getCartId(req);
  if (!cartId) {
    return errorResponse("NOT_FOUND", "Your cart is empty.", {
      requestId: requestIdFor(req),
    });
  }

  const code = readPromoCode(await readJsonObject(req));
  if (!code || code.length > 40 || !/^[A-Za-z0-9_-]+$/.test(code)) {
    return errorResponse("VALIDATION_ERROR", "Enter a valid coupon code.", {
      requestId: requestIdFor(req),
      details: { field: "code" },
    });
  }

  const result = await cartRequest(
    "POST",
    `/store/carts/${encodeURIComponent(cartId)}/promotions`,
    { promo_codes: [code] }
  );
  if (!result.ok) {
    return promoError(req, result.status, result.message);
  }
  return NextResponse.json({ cart: normalizeCart(result.cart) });
}

/**
 * DELETE /api/cart/promotions
 * Removes an applied promotion code from the guest cart.
 */
export async function DELETE(req: NextRequest) {
  const limited = await enforceRateLimit(req, "cart_promo", 20);
  if (limited) return limited;

  const cartId = getCartId(req);
  if (!cartId) {
    return errorResponse("NOT_FOUND", "Your cart is empty.", {
      requestId: requestIdFor(req),
    });
  }

  const code = readPromoCode(await readJsonObject(req));
  if (!code) {
    return errorResponse("VALIDATION_ERROR", "Coupon code is required.", {
      requestId: requestIdFor(req),
      details: { field: "code" },
    });
  }

  const result = await cartRequest(
    "DELETE",
    `/store/carts/${encodeURIComponent(cartId)}/promotions`,
    { promo_codes: [code] }
  );
  if (!result.ok) {
    return promoError(req, result.status, result.message);
  }
  return NextResponse.json({ cart: normalizeCart(result.cart) });
}
