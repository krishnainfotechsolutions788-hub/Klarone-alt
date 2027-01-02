import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { sendError } from "../../../lib/api";
import {
  eventIdFrom,
  finishWebhookEvent,
  rawBodyOf,
  storeWebhookEvent,
} from "../../../lib/webhooks";
import {
  processShiprocketTracking,
  verifyShiprocketToken,
} from "../../../lib/shiprocket";

/**
 * POST /hooks/shiprocket
 * Verifies the shared Shiprocket webhook token/signature over the raw body
 * (fails closed when `SHIPROCKET_WEBHOOK_TOKEN` is unset), stores the event
 * idempotently in `webhook_event`, then records `shipment_event` rows and
 * advances COD/order status (shipped / delivered / RTO) with customer emails.
 */
export async function POST(req: MedusaRequest, res: MedusaResponse) {
  try {
    const rawBody = rawBodyOf(req);
    const valid = verifyShiprocketToken({
      headers: req.headers as Record<string, unknown>,
      query: req.query as Record<string, unknown> | undefined,
      rawBody,
    });
    if (!valid) {
      // No side effects for invalid signatures.
      sendError(
        req,
        res,
        "WEBHOOK_SIGNATURE_INVALID",
        "Webhook token verification failed.",
        undefined,
        401
      );
      return;
    }

    let payload: any = null;
    try {
      payload = JSON.parse(rawBody.toString("utf8"));
    } catch {
      sendError(req, res, "VALIDATION_ERROR", "Webhook body must be valid JSON.");
      return;
    }
    const data = payload?.data && typeof payload.data === "object" ? payload.data : payload;
    const eventName =
      typeof payload?.event === "string"
        ? payload.event
        : typeof data?.current_status === "string"
          ? `shipment.${data.current_status}`
          : typeof data?.status === "string"
            ? `shipment.${data.status}`
            : null;
    const eventId = eventIdFrom(
      req.headers as Record<string, unknown>,
      "x-shiprocket-event-id",
      payload,
      rawBody
    );
    const stored = await storeWebhookEvent(req.scope, {
      provider: "shiprocket",
      eventId,
      eventType: eventName,
      payload,
      signatureValid: true,
    });
    if (stored.duplicate || !stored.id) {
      res.status(200).json({ duplicate: true });
      return;
    }
    try {
      const result = await processShiprocketTracking(req.scope, { payload, eventName });
      await finishWebhookEvent(
        req.scope,
        stored.id,
        result.processed ? "processed" : "ignored",
        result.processed ? null : result.reason ?? "ignored"
      );
      res.status(200).json({ received: true, ...result });
    } catch (error) {
      console.error("[shiprocket-webhook] processing failed", error);
      await finishWebhookEvent(
        req.scope,
        stored.id,
        "failed",
        error instanceof Error ? error.message : String(error)
      ).catch(() => undefined);
      sendError(req, res, "INTERNAL_ERROR", "Webhook processing failed.");
    }
  } catch (error) {
    console.error("[shiprocket-webhook] fatal error", error);
    sendError(req, res, "INTERNAL_ERROR", "Webhook processing failed.");
  }
}
