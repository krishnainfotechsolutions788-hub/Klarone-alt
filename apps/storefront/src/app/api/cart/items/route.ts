import { NextRequest, NextResponse } from "next/server";
import { enforceRateLimit } from "@/lib/server/rate-limit";
import {
  attachCartCookie,
  cartRequest,
  createStoreCart,
  fetchStoreCart,
  getCartId,
  mapCartErrorStatus,
  normalizeCart,
  type MedusaCart,
} from "@/lib/server/cart";
import { errorResponse, readJsonObject, requestIdFor } from "@/lib/server/http";

export const dynamic = "force-dynamic";

/**
 * POST /api/cart/items
 * Adds a catalog variant to the guest cart, creating a Medusa cart lazily.
 */
export async function POST(req: NextRequest) {
  const limited = await enforceRateLimit(req, "cart_add", 60);
  if (limited) return limited;

  const body = await readJsonObject(req);
  const variantId =
    typeof body?.variant_id === "string" ? body.variant_id.trim() : "";
  const rawQuantity = body?.quantity === undefined ? 1 : Number(body.quantity);
  const quantity = Number.isInteger(rawQuantity) ? rawQuantity : 0;

  if (!variantId) {
    return errorResponse("VALIDATION_ERROR", "A product variant is required.", {
      requestId: requestIdFor(req),
      details: { field: "variant_id" },
    });
  }
  if (quantity < 1 || quantity > 10) {
    return errorResponse("VALIDATION_ERROR", "Quantity must be between 1 and 10.", {
      requestId: requestIdFor(req),
      details: { field: "quantity" },
    });
  }

  try {
    let cartId = getCartId(req);
    let cart: MedusaCart | null = null;
    let created = false;

    if (cartId) {
      cart = await fetchStoreCart(cartId).catch(() => null);
    }
    if (!cart || cart.completed_at) {
      cart = await createStoreCart();
      cartId = cart.id;
      created = true;
    }

    const result = await cartRequest(
      "POST",
      `/store/carts/${encodeURIComponent(cartId!)}/line-items`,
      { variant_id: variantId, quantity }
    );
    if (!result.ok) {
      return errorResponse(
        mapCartErrorStatus(result.status),
        result.message,
        {
          status: result.status === 400 ? 422 : result.status,
          requestId: requestIdFor(req),
        }
      );
    }

    const response = NextResponse.json({ cart: normalizeCart(result.cart) });
    if (created) attachCartCookie(response, cartId!);
    return response;
  } catch (error) {
    console.error("[api/cart/items] failed", error);
    return errorResponse(
      "SERVICE_UNAVAILABLE",
      "Your cart is temporarily unavailable. Please try again.",
      { requestId: requestIdFor(req) }
    );
  }
}
