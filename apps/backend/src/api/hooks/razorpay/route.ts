import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import type { MedusaContainer } from "@medusajs/framework/types";
import { CheckoutError, sendError } from "../../../lib/api";
import { verifyWebhookSignature } from "../../../lib/razorpay";
import {
  completePrepaidPayment,
  getSessionById,
  getSessionByRazorpayOrderId,
  updateSession,
  type CheckoutSessionRow,
} from "../../../lib/checkout";
import {
  eventIdFrom,
  finishWebhookEvent,
  rawBodyOf,
  storeWebhookEvent,
} from "../../../lib/webhooks";

interface ProcessOutcome {
  status: "processed" | "ignored" | "failed";
  error?: string;
}

async function processRazorpayEvent(
  container: MedusaContainer,
  eventName: string,
  payload: any
): Promise<ProcessOutcome> {
  const payment = payload?.payload?.payment?.entity ?? null;
  const orderEntity = payload?.payload?.order?.entity ?? null;
  const paymentId = typeof payment?.id === "string" ? payment.id : null;
  const razorpayOrderId =
    (typeof payment?.order_id === "string" && payment.order_id) ||
    (typeof orderEntity?.id === "string" && orderEntity.id) ||
    null;

  if (eventName === "payment.captured" || eventName === "order.paid") {
    let session: CheckoutSessionRow | null = null;
    const notesSessionId = payment?.notes?.checkout_session_id;
    if (typeof notesSessionId === "string" && notesSessionId) {
      session = await getSessionById(container, notesSessionId).catch(() => null);
    }
    if (!session && razorpayOrderId) {
      session = await getSessionByRazorpayOrderId(container, razorpayOrderId).catch(() => null);
    }
    if (!session) {
      return { status: "ignored", error: "session_not_found" };
    }
    if (!paymentId) {
      return { status: "ignored", error: "payment_id_missing" };
    }
    try {
      await completePrepaidPayment(container, {
        sessionId: session.id,
        razorpayOrderId: razorpayOrderId ?? undefined,
        razorpayPaymentId: paymentId,
        source: "webhook",
        amountPaiseFromEvent:
          payment?.amount !== undefined && Number.isFinite(Number(payment.amount))
            ? Number(payment.amount)
            : undefined,
      });
      return { status: "processed" };
    } catch (error) {
      if (error instanceof CheckoutError) {
        if (error.code === "CART_CHANGED") {
          // Auto-refund / already-refunded path: handled, do not retry.
          return { status: "processed" };
        }
        if (error.code === "NOT_FOUND") {
          return { status: "ignored", error: error.message };
        }
        return { status: "failed", error: error.message };
      }
      const message = error instanceof Error ? error.message : "Unexpected webhook error";
      console.error("[razorpay-webhook] processing failed", error);
      return { status: "failed", error: message };
    }
  }

  if (eventName === "payment.failed") {
    if (!razorpayOrderId) return { status: "ignored", error: "order_id_missing" };
    const session =
      (typeof payment?.notes?.checkout_session_id === "string"
        ? await getSessionById(container, payment.notes.checkout_session_id).catch(() => null)
        : null) ?? (await getSessionByRazorpayOrderId(container, razorpayOrderId).catch(() => null));
    if (!session) return { status: "ignored", error: "session_not_found" };
    if (session.status === "pending_payment" || session.status === "processing") {
      await updateSession(container, session.id, {
        status: "payment_failed",
        razorpay_payment_id: paymentId ?? session.razorpay_payment_id,
        failure_reason: "payment_failed",
      });
    }
    // If the order is already confirmed, an out-of-order failure is stored
    // without downgrading the confirmed payment.
    return { status: "processed" };
  }

  if (
    eventName === "refund.created" ||
    eventName === "refund.processed" ||
    eventName === "refund.failed" ||
    eventName.startsWith("refund.")
  ) {
    // Refund lifecycle events are stored for reconciliation; out-of-order
    // provider states are reconciled against the latest event.
    console.log(
      `[razorpay-webhook] refund event stored: ${eventName} refund=${payload?.payload?.refund?.entity?.id ?? "unknown"}`
    );
    return { status: "processed" };
  }

  return { status: "ignored", error: `unhandled_event:${eventName || "unknown"}` };
}

/**
 * POST /hooks/razorpay
 * Raw-body HMAC-SHA256 verification against `X-Razorpay-Signature`, then
 * store-then-process with duplicate `(provider, event_id)` returning
 * `200 { duplicate: true }` (`API_SPEC.md` §8, `PAYMENT_SPEC.md` §6.4).
 */
export async function POST(req: MedusaRequest, res: MedusaResponse) {
  try {
    const rawBody = rawBodyOf(req);
    const signatureHeader = req.headers["x-razorpay-signature"];
    const signature = Array.isArray(signatureHeader)
      ? signatureHeader[0]
      : signatureHeader ?? "";
    if (!signature || !verifyWebhookSignature(rawBody, signature)) {
      // Invalid signature: no side effects.
      sendError(
        req,
        res,
        "WEBHOOK_SIGNATURE_INVALID",
        "Webhook signature verification failed.",
        undefined,
        401
      );
      return;
    }

    let payload: any = null;
    try {
      payload = JSON.parse(rawBody.toString("utf8"));
    } catch {
      payload = req.body ?? null;
    }
    const eventName = typeof payload?.event === "string" ? payload.event : "";
    const eventId = eventIdFrom(
      req.headers as Record<string, unknown>,
      "x-razorpay-event-id",
      payload,
      rawBody
    );

    const stored = await storeWebhookEvent(req.scope, {
      provider: "razorpay",
      eventId,
      eventType: eventName || null,
      payload,
      signatureValid: true,
    });
    if (stored.duplicate || !stored.id) {
      res.status(200).json({ duplicate: true });
      return;
    }

    let outcome: ProcessOutcome;
    try {
      outcome = await processRazorpayEvent(req.scope, eventName, payload);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Unexpected webhook error";
      console.error("[razorpay-webhook] unhandled error", error);
      outcome = { status: "failed", error: message };
    }
    await finishWebhookEvent(req.scope, stored.id, outcome.status, outcome.error).catch(
      () => undefined
    );
    // 2xx once the event is durably stored (`API_SPEC.md` §8).
    res.status(200).json({
      received: true,
      status: outcome.status,
      ...(outcome.error ? { note: outcome.error } : {}),
    });
  } catch (error) {
    console.error("[razorpay-webhook] fatal error", error);
    sendError(req, res, "INTERNAL_ERROR", "Webhook processing failed.");
  }
}
