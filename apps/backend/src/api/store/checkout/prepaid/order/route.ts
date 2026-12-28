import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { requireInternalKey } from "../../../../../lib/internal-key";
import {
  bodyOf,
  handleRouteError,
  idempotencyKeyFrom,
  sendError,
  stringField,
} from "../../../../../lib/api";
import { enforceRateLimit } from "../../../../../lib/rate-limit";
import { createPrepaidCheckout } from "../../../../../lib/checkout";

/**
 * POST /store/checkout/prepaid/order (internal)
 * Validates the cart, snapshots server-side totals, creates a Razorpay order
 * and returns the Checkout.js payload (`PAYMENT_SPEC.md` §6).
 * Rate limit: 10/min per IP.
 */
export async function POST(req: MedusaRequest, res: MedusaResponse) {
  if (!requireInternalKey(req, res)) return;
  if (!enforceRateLimit(req, res, { name: "checkout_order", limit: 10 })) return;
  try {
    const body = bodyOf(req);
    const cartId = (stringField(body, "cart_id") ?? "").trim();
    if (!cartId) {
      sendError(req, res, "VALIDATION_ERROR", "cart_id is required.", { field: "cart_id" });
      return;
    }
    const address = body.address ?? body.shipping_address;
    if (!address) {
      sendError(req, res, "VALIDATION_ERROR", "Delivery address is required.", {
        field: "address",
      });
      return;
    }
    const result = await createPrepaidCheckout(req.scope, {
      cartId,
      addressRaw: address,
      idempotencyKey: idempotencyKeyFrom(req),
    });
    res.status(200).json(result);
  } catch (error) {
    handleRouteError(req, res, error);
  }
}
