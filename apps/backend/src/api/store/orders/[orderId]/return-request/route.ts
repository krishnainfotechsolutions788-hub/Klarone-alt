import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { requireInternalKey } from "../../../../../lib/internal-key";
import { bodyOf, handleRouteError, sendError, stringField } from "../../../../../lib/api";
import { enforceRateLimit } from "../../../../../lib/rate-limit";
import {
  createReturnRequest,
  notifyPostPurchaseRequest,
  requireCustomerToken,
} from "../../../../../lib/account";

/**
 * POST /store/orders/:orderId/return-request
 * Customer-authenticated return request (`API_SPEC.md` §5.3). Creates a
 * `requested` return row with reason, notes, and optional photo object keys.
 */
export async function POST(req: MedusaRequest, res: MedusaResponse) {
  if (!requireInternalKey(req, res)) return;
  if (!enforceRateLimit(req, res, { name: "order-return-request", limit: 20 })) return;
  try {
    const orderId = String((req.params as Record<string, string>).orderId ?? "").trim();
    if (!orderId) {
      sendError(req, res, "VALIDATION_ERROR", "Order id is required.");
      return;
    }
    const { customerId } = await requireCustomerToken(req);
    const body = bodyOf(req);
    const reasonCode = stringField(body, "reason_code") ?? "";
    const notes = stringField(body, "notes") ?? null;
    const result = await createReturnRequest(req.scope, customerId, orderId, {
      reason_code: reasonCode,
      notes,
      photo_object_keys: body.photo_object_keys,
    });
    await notifyPostPurchaseRequest(req.scope, {
      orderId,
      requestId: result.request_id,
      requestType: "return",
      reasonCode: reasonCode.trim(),
      notes,
    });
    res.setHeader("Cache-Control", "no-store");
    res.status(201).json(result);
  } catch (error) {
    handleRouteError(req, res, error);
  }
}
