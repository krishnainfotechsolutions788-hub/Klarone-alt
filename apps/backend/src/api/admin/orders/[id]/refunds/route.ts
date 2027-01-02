import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { adminActorOf, adminHasPermission, writeAuditLog } from "../../../../../lib/access";
import { CheckoutError, bodyOf, handleRouteError } from "../../../../../lib/api";
import { headerIdempotencyKey, runIdempotent } from "../../../../../lib/idempotency";
import { createOrderRefund } from "../../../../../lib/refunds";

/**
 * POST /admin/orders/:id/refunds
 * Body `{ amount_paise, method, reason, payout_reference? }`.
 * Order Manager (`refunds.request`) creates a requested refund; Finance
 * (`refunds.process`) executes immediately. Idempotent via `Idempotency-Key`.
 */
export async function POST(req: MedusaRequest, res: MedusaResponse) {
  try {
    await runIdempotent(req, res, req.scope, "order_refund_create", async () => {
      const actor = adminActorOf(req)!;
      const canProcess = adminHasPermission(req, "refunds.process");
      const orderId = String(req.params.id);
      const body = bodyOf(req);
      const amountRaw = body.amount_paise;
      if (amountRaw === undefined || amountRaw === null) {
        throw new CheckoutError("VALIDATION_ERROR", "amount_paise is required.", {
          field: "amount_paise",
        });
      }
      const method = String(body.method ?? "").trim();
      if (!method) {
        throw new CheckoutError("VALIDATION_ERROR", "method is required.", { field: "method" });
      }
      const reason = typeof body.reason === "string" ? body.reason : "";
      const payoutReference =
        typeof body.payout_reference === "string" ? body.payout_reference : null;
      const result = await createOrderRefund(req.scope, {
        orderId,
        amountPaise: Number(amountRaw),
        method: method as any,
        reason,
        payoutReference,
        actorUserId: actor.userId,
        canProcess,
        idempotencyKey: headerIdempotencyKey(req),
      });
      await writeAuditLog(req.scope, req, {
        actor,
        action: result.executed ? "order.refund_processed" : "order.refund_requested",
        resourceType: "refund",
        resourceId: result.refund.id,
        after: {
          order_id: orderId,
          amount_paise: result.refund.amount_paise,
          method: result.refund.method,
          status: result.refund.status,
          payout_reference: result.refund.payout_reference,
          razorpay_refund_id: result.refund.razorpay_refund_id,
          reason: result.refund.reason,
        },
      });
      return {
        status: result.statusCode,
        body: { refund: result.refund, executed: result.executed },
      };
    });
  } catch (error) {
    handleRouteError(req, res, error);
  }
}

export const AUTHENTICATE = false;
