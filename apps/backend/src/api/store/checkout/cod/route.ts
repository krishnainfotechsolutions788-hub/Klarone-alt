import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { requireInternalKey } from "../../../../lib/internal-key";
import {
  bodyOf,
  handleRouteError,
  idempotencyKeyFrom,
  sendError,
  stringField,
} from "../../../../lib/api";
import { enforceRateLimit } from "../../../../lib/rate-limit";
import { createCodCheckout } from "../../../../lib/checkout";

/**
 * POST /store/checkout/cod (internal)
 * Places a Cash on Delivery order with `cod_status = pending_confirmation`,
 * adding the configured COD fee line and setting `confirmation_due_at`.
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
    const result = await createCodCheckout(req.scope, {
      cartId,
      addressRaw: address,
      idempotencyKey: idempotencyKeyFrom(req),
    });
    res.status(200).json(result);
  } catch (error) {
    handleRouteError(req, res, error);
  }
}
