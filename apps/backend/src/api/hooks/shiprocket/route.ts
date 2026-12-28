import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { sendError } from "../../../lib/api";
import {
  eventIdFrom,
  finishWebhookEvent,
  rawBodyOf,
  storeWebhookEvent,
} from "../../../lib/webhooks";

/**
 * POST /hooks/shiprocket (stub — Phase 4)
 * Tracking / COD remittance integration is finalized when Shiprocket
 * credentials + webhook contract are verified (OD-A01). Verifies the optional
 * shared token when `SHIPROCKET_WEBHOOK_TOKEN` is configured, stores the event
 * idempotently and returns 2xx. Side effects land in a later phase.
 */
export async function POST(req: MedusaRequest, res: MedusaResponse) {
  try {
    const rawBody = rawBodyOf(req);
    const expectedToken = process.env.SHIPROCKET_WEBHOOK_TOKEN?.trim() ?? "";
    if (expectedToken) {
      const header = req.headers["x-shiprocket-token"] ?? req.headers["x-api-key"];
      const provided = Array.isArray(header) ? header[0] : header ?? "";
      const queryToken =
        typeof (req.query as Record<string, unknown> | undefined)?.token === "string"
          ? String((req.query as Record<string, unknown>).token)
          : "";
      if (provided !== expectedToken && queryToken !== expectedToken) {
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
    }

    let payload: any = null;
    try {
      payload = JSON.parse(rawBody.toString("utf8"));
    } catch {
      payload = req.body ?? null;
    }
    const eventName =
      typeof payload?.event === "string"
        ? payload.event
        : typeof payload?.status === "string"
          ? `shipment.${payload.status}`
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
    await finishWebhookEvent(req.scope, stored.id, "ignored", "stub_not_implemented").catch(
      () => undefined
    );
    res.status(200).json({ received: true, stub: true });
  } catch (error) {
    console.error("[shiprocket-webhook] fatal error", error);
    sendError(req, res, "INTERNAL_ERROR", "Webhook processing failed.");
  }
}
