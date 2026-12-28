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

interface RouteContext {
  params: Promise<{ lineId: string }>;
}

function cartMutationError(
  req: NextRequest,
  status: number,
  message: string
): NextResponse {
  return errorResponse(mapCartErrorStatus(status), message, {
    status: status === 400 ? 422 : status,
    requestId: requestIdFor(req),
  });
}

/**
 * PATCH /api/cart/items/:lineId
 * Updates a cart line quantity (0 removes the line).
 */
export async function PATCH(req: NextRequest, context: RouteContext) {
  const limited = await enforceRateLimit(req, "cart_update", 60);
  if (limited) return limited;

  const cartId = getCartId(req);
  if (!cartId) {
    return errorResponse("NOT_FOUND", "Your cart is empty.", {
      requestId: requestIdFor(req),
    });
  }

  const { lineId } = await context.params;
  const body = await readJsonObject(req);
  const quantity = Number(body?.quantity);
  if (!Number.isInteger(quantity) || quantity < 0 || quantity > 10) {
    return errorResponse("VALIDATION_ERROR", "Quantity must be between 1 and 10.", {
      requestId: requestIdFor(req),
      details: { field: "quantity" },
    });
  }

  const result =
    quantity === 0
      ? await cartRequest(
          "DELETE",
          `/store/carts/${encodeURIComponent(cartId)}/line-items/${encodeURIComponent(lineId)}`
        )
      : await cartRequest(
          "POST",
          `/store/carts/${encodeURIComponent(cartId)}/line-items/${encodeURIComponent(lineId)}`,
          { quantity }
        );
  if (!result.ok) {
    return cartMutationError(req, result.status, result.message);
  }
  return NextResponse.json({ cart: normalizeCart(result.cart) });
}

/**
 * DELETE /api/cart/items/:lineId
 * Removes a line item from the cart.
 */
export async function DELETE(req: NextRequest, context: RouteContext) {
  const limited = await enforceRateLimit(req, "cart_update", 60);
  if (limited) return limited;

  const cartId = getCartId(req);
  if (!cartId) {
    return errorResponse("NOT_FOUND", "Your cart is empty.", {
      requestId: requestIdFor(req),
    });
  }

  const { lineId } = await context.params;
  const result = await cartRequest(
    "DELETE",
    `/store/carts/${encodeURIComponent(cartId)}/line-items/${encodeURIComponent(lineId)}`
  );
  if (!result.ok) {
    return cartMutationError(req, result.status, result.message);
  }
  return NextResponse.json({ cart: normalizeCart(result.cart) });
}
