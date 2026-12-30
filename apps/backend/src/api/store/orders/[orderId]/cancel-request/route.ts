import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { requireInternalKey } from "../../../../../lib/internal-key";
import { bodyOf, handleRouteError, sendError, stringField } from "../../../../../lib/api";
import { enforceRateLimit } from "../../../../../lib/rate-limit";
import {
  createCancelRequest,
  notifyPostPurchaseRequest,
  resolveOrderAccess,
} from "../../../../../lib/account";

/**
 * POST /store/orders/:orderId/cancel-request
 * Customer-authenticated or guest lookup token (`API_SPEC.md` §5.3).
 * Only allowed before dispatch; creates a `requested` cancellation row.
 */
export async function POST(req: MedusaRequest, res: MedusaResponse) {
  if (!requireInternalKey(req, res)) return;
  if (!enforceRateLimit(req, res, { name: "order-cancel-request", limit: 20 })) return;
  try {
    const orderId = String((req.params as Record<string, string>).orderId ?? "").trim();
    if (!orderId) {
      sendError(req, res, "VALIDATION_ERROR", "Order id is required.");
      return;
    }
    const access = await resolveOrderAccess(req.scope, req, orderId);
    const body = bodyOf(req);
    const result = await createCancelRequest(req.scope, access, {
      reason: stringField(body, "reason") ?? "",
      notes: stringField(body, "notes") ?? null,
    });
    await notifyPostPurchaseRequest(req.scope, {
      orderId,
      requestId: result.request_id,
      requestType: "cancel",
      reasonCode: (stringField(body, "reason") ?? "").trim(),
      notes: stringField(body, "notes") ?? null,
    });
    res.setHeader("Cache-Control", "no-store");
    res.status(201).json(result);
  } catch (error) {
    handleRouteError(req, res, error);
  }
}
