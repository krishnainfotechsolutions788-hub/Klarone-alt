import { NextRequest, NextResponse } from "next/server";
import { enforceRateLimit } from "@/lib/server/rate-limit";
import {
  clearCartCookie,
  fetchStoreCart,
  getCartId,
  normalizeCart,
} from "@/lib/server/cart";
import { errorResponse, requestIdFor } from "@/lib/server/http";

export const dynamic = "force-dynamic";

/**
 * GET /api/cart
 * Returns the guest cart stored behind the httpOnly `klarone_cart_id` cookie.
 */
export async function GET(req: NextRequest) {
  const limited = await enforceRateLimit(req, "cart_read", 120);
  if (limited) return limited;

  try {
    const cartId = getCartId(req);
    if (!cartId) {
      return NextResponse.json({ cart: null });
    }

    const cart = await fetchStoreCart(cartId);
    if (!cart) {
      const res = NextResponse.json({ cart: null });
      clearCartCookie(res);
      return res;
    }
    if (cart.completed_at) {
      const res = NextResponse.json({ cart: null });
      clearCartCookie(res);
      return res;
    }
    return NextResponse.json({ cart: normalizeCart(cart) });
  } catch (error) {
    console.error("[api/cart] failed", error);
    return errorResponse(
      "SERVICE_UNAVAILABLE",
      "Your cart is temporarily unavailable. Please try again.",
      { requestId: requestIdFor(req) }
    );
  }
}
