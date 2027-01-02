import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { adminActorOf, writeAuditLog } from "../../../../../lib/access";
import { bodyOf, handleRouteError, stringField } from "../../../../../lib/api";
import { runIdempotent } from "../../../../../lib/idempotency";
import { processRefundById } from "../../../../../lib/refunds";

/**
 * POST /admin/refunds/:id/process - Finance executes a requested refund
 * (Razorpay refund or COD bank/UPI payout). Idempotent.
 */
export async function POST(req: MedusaRequest, res: MedusaResponse) {
  try {
    await runIdempotent(req, res, req.scope, "refund_process", async () => {
      const actor = adminActorOf(req)!;
      const refundId = String(req.params.id);
      const body = bodyOf(req);
      const payoutReference = stringField(body, "payout_reference") ?? null;
      const result = await processRefundById(req.scope, refundId, {
        actorUserId: actor.userId,
        payoutReference,
      });
      if (result.changed) {
        await writeAuditLog(req.scope, req, {
          actor,
          action: "order.refund_processed",
          resourceType: "refund",
          resourceId: refundId,
          before: { status: "requested" },
          after: {
            status: result.refund.status,
            amount_paise: result.refund.amount_paise,
            method: result.refund.method,
            payout_reference: result.refund.payout_reference,
            razorpay_refund_id: result.refund.razorpay_refund_id,
          },
        });
      }
      return { status: 200, body: { refund: result.refund, already_processed: !result.changed } };
    });
  } catch (error) {
    handleRouteError(req, res, error);
  }
}

export const AUTHENTICATE = false;
