import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { adminActorOf, writeAuditLog } from "../../../../../lib/access";
import { bodyOf, handleRouteError, stringField } from "../../../../../lib/api";
import { runIdempotent } from "../../../../../lib/idempotency";
import { cancelOrderAdmin } from "../../../../../lib/ops";

/** POST /admin/orders/:id/cancel - cancel an order before dispatch. */
export async function POST(req: MedusaRequest, res: MedusaResponse) {
  try {
    await runIdempotent(req, res, req.scope, "order_cancel", async () => {
      const actor = adminActorOf(req)!;
      const orderId = String(req.params.id);
      const body = bodyOf(req);
      const reason = stringField(body, "reason") ?? "";
      const result = await cancelOrderAdmin(req.scope, orderId, actor.userId, reason);
      await writeAuditLog(req.scope, req, {
        actor,
        action: "order.cancelled",
        resourceType: "order",
        resourceId: orderId,
        before: { canceled_at: null },
        after: {
          canceled_at: new Date().toISOString(),
          reason,
          refund_created: result.refund_created,
          refund_id: result.refund_id,
        },
      });
      return { status: 200, body: result };
    });
  } catch (error) {
    handleRouteError(req, res, error);
  }
}

export const AUTHENTICATE = false;
