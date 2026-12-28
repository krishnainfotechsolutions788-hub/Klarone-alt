import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { requireInternalKey } from "../../../../../lib/internal-key";
import { bodyOf, handleRouteError, sendError, stringField } from "../../../../../lib/api";
import { getCheckoutConfig } from "../../../../../lib/checkout-config";
import {
  getSessionById,
  updateSession,
} from "../../../../../lib/checkout";
import { mockPaymentSignature } from "../../../../../lib/razorpay";

/**
 * POST /store/checkout/mock/pay (internal, non-production mock mode only)
 * Simulates the Razorpay Checkout.js callback so local/staging flows can be
 * exercised end-to-end without provider keys. Disabled outside mock mode.
 * Body: `{ checkout_session_id, outcome?: "success" | "failure" }`.
 */
export async function POST(req: MedusaRequest, res: MedusaResponse) {
  if (!requireInternalKey(req, res)) return;
  try {
    const config = getCheckoutConfig();
    if (!config.razorpayMock) {
      sendError(req, res, "NOT_FOUND", "Mock payments are not enabled.");
      return;
    }
    const body = bodyOf(req);
    const sessionId = (stringField(body, "checkout_session_id") ?? "").trim();
    const outcome = (stringField(body, "outcome") ?? "success").trim();
    if (!sessionId) {
      sendError(req, res, "VALIDATION_ERROR", "checkout_session_id is required.", {
        field: "checkout_session_id",
      });
      return;
    }
    const session = await getSessionById(req.scope, sessionId);
    if (!session || session.payment_method !== "prepaid") {
      sendError(req, res, "NOT_FOUND", "Checkout session not found.");
      return;
    }
    if (!session.razorpay_order_id?.startsWith("order_mock_")) {
      sendError(req, res, "CONFLICT", "This session is not a mock payment session.");
      return;
    }
    if (outcome === "failure") {
      if (session.status === "pending_payment") {
        await updateSession(req.scope, session.id, {
          status: "payment_failed",
          failure_reason: "mock_payment_failed",
        });
      }
      res.status(200).json({
        status: "failed",
        razorpay_order_id: session.razorpay_order_id,
        failure_reason: "mock_payment_failed",
      });
      return;
    }
    const paymentId = `pay_mock_${session.id.slice(-16)}${Date.now().toString(36).slice(-4)}`;
    const signature = mockPaymentSignature(session.razorpay_order_id, paymentId);
    res.status(200).json({
      status: "success",
      razorpay_order_id: session.razorpay_order_id,
      razorpay_payment_id: paymentId,
      razorpay_signature: signature,
      mock: true,
    });
  } catch (error) {
    handleRouteError(req, res, error);
  }
}
