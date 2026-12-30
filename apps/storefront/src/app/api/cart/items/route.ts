import { NextRequest, NextResponse } from "next/server";
import { enforceRateLimit } from "@/lib/server/rate-limit";
import {
  attachCartCookie,
  attachCartToCustomer,
  cartRequest,
  createStoreCart,
  fetchStoreCart,
  getCartId,
  mapCartErrorStatus,
  normalizeCart,
  type MedusaCart,
} from "@/lib/server/cart";
import { errorResponse, readJsonObject, requestIdFor } from "@/lib/server/http";
import { getSessionToken } from "@/lib/server/session";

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
  // Optional AI attribution copied onto cart → order metadata for purchase
  // outcomes (`AI_SPEC.md` §10.3). Never trusted for pricing or access.
  const aiSessionId =
    typeof body?.ai_session_id === "string" && body.ai_session_id.trim().length <= 80
      ? body.ai_session_id.trim()
      : null;
  const aiTurnId =
    typeof body?.ai_turn_id === "string" && body.ai_turn_id.trim().length <= 80
      ? body.ai_turn_id.trim()
      : null;
  const aiProductId =
    typeof body?.product_id === "string" && body.product_id.trim().length <= 120
      ? body.product_id.trim()
      : null;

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

    // If the shopper is signed in, attach the cart so any resulting order is
    // linked to their account (covers carts opened after login/registration).
    const sessionToken = getSessionToken(req);
    if (sessionToken) {
      await attachCartToCustomer(cartId!, sessionToken);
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

    let finalCart = result.cart;
    if (aiSessionId || aiTurnId || aiProductId) {
      const existingMetadata =
        result.cart.metadata && typeof result.cart.metadata === "object"
          ? result.cart.metadata
          : {};
      const metadata: Record<string, unknown> = { ...existingMetadata };
      if (aiSessionId) metadata.ai_session_id = aiSessionId;
      if (aiTurnId) metadata.ai_turn_id = aiTurnId;
      if (aiProductId) metadata.ai_product_id = aiProductId;
      const metaResult = await cartRequest(
        "POST",
        `/store/carts/${encodeURIComponent(cartId!)}`,
        { metadata }
      );
      if (metaResult.ok) finalCart = metaResult.cart;
    }

    const response = NextResponse.json({ cart: normalizeCart(finalCart) });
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
