import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { requireInternalKey } from "../../../../lib/internal-key";
import { bodyOf, handleRouteError, sendError, stringField } from "../../../../lib/api";
import { enforceRateLimit } from "../../../../lib/rate-limit";
import { lookupGuestOrder } from "../../../../lib/checkout";
import { signGuestLookupToken } from "../../../../lib/auth-tokens";

/**
 * POST /store/orders/lookup (internal)
 * Guest order access with order ID + email (`API_SPEC.md` §5.3). Always the
 * same generic 404 for an unknown order or mismatched email.
 */
export async function POST(req: MedusaRequest, res: MedusaResponse) {
  if (!requireInternalKey(req, res)) return;
  if (!enforceRateLimit(req, res, { name: "order_lookup", limit: 10 })) return;
  try {
    const body = bodyOf(req);
    const orderId = (stringField(body, "order_id") ?? "").trim();
    const email = (stringField(body, "email") ?? "").trim();
    if (!orderId || !email) {
      sendError(req, res, "VALIDATION_ERROR", "Order ID and email are required.", {
        fields: ["order_id", "email"],
      });
      return;
    }
    const summary = await lookupGuestOrder(req.scope, { orderId, email });
    // Short-lived guest token (30 min) lets the guest view the invoice and
    // raise a cancellation request without creating an account (`API_SPEC.md` §5.3).
    const lookupToken = signGuestLookupToken(summary.order_id);
    res.setHeader("Cache-Control", "no-store");
    res.status(200).json({ ...summary, lookup_token: lookupToken });
  } catch (error) {
    handleRouteError(req, res, error);
  }
}
