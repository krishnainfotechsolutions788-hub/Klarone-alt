import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { requireInternalKey } from "../../../../../lib/internal-key";
import {
  bodyOf,
  CheckoutError,
  handleRouteError,
  sendError,
  stringField,
} from "../../../../../lib/api";
import { enforceRateLimit } from "../../../../../lib/rate-limit";
import { verifyCheckoutSignature } from "../../../../../lib/razorpay";
import { completePrepaidPayment } from "../../../../../lib/checkout";

/**
 * POST /store/checkout/prepaid/verify (internal)
 * Browser callback: verifies the Razorpay Checkout.js signature and completes
 * the order idempotently (same path as the webhook).
 */
export async function POST(req: MedusaRequest, res: MedusaResponse) {
  if (!requireInternalKey(req, res)) return;
  if (!enforceRateLimit(req, res, { name: "checkout_verify", limit: 30 })) return;
  try {
    const body = bodyOf(req);
    const sessionId = (stringField(body, "checkout_session_id") ?? "").trim();
    const orderId = (stringField(body, "razorpay_order_id") ?? "").trim();
    const paymentId = (stringField(body, "razorpay_payment_id") ?? "").trim();
    const signature = (stringField(body, "razorpay_signature") ?? "").trim();
    if (!sessionId || !orderId || !paymentId || !signature) {
      sendError(req, res, "VALIDATION_ERROR", "Incomplete payment verification payload.", {
        fields: ["checkout_session_id", "razorpay_order_id", "razorpay_payment_id", "razorpay_signature"],
      });
      return;
    }
    const valid = verifyCheckoutSignature({
      orderId,
      paymentId,
      signature,
      mock: body.mock === true,
    });
    if (!valid) {
      throw new CheckoutError(
        "PAYMENT_FAILED",
        "We couldn't verify this payment. If money was deducted, it will be auto-refunded or reconciled by our team.",
        { reason: "invalid_signature", checkout_session_id: sessionId },
        409
      );
    }
    const result = await completePrepaidPayment(req.scope, {
      sessionId,
      razorpayOrderId: orderId,
      razorpayPaymentId: paymentId,
      source: "browser",
    });
    res.status(200).json(result);
  } catch (error) {
    handleRouteError(req, res, error);
  }
}
