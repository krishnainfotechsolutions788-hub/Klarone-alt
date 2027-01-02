import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { adminActorOf, writeAuditLog } from "../../../../../../lib/access";
import { bodyOf, handleRouteError, stringField } from "../../../../../../lib/api";
import { runIdempotent } from "../../../../../../lib/idempotency";
import { cancelCodOrderAdmin } from "../../../../../../lib/ops";

/** POST /admin/orders/:id/cod/cancel - cancel a COD order before dispatch. */
export async function POST(req: MedusaRequest, res: MedusaResponse) {
  try {
    await runIdempotent(req, res, req.scope, "order_cod_cancel", async () => {
      const actor = adminActorOf(req)!;
      const orderId = String(req.params.id);
      const body = bodyOf(req);
      const reason = stringField(body, "reason") ?? null;
      const result = await cancelCodOrderAdmin(req.scope, orderId, actor.userId, reason);
      await writeAuditLog(req.scope, req, {
        actor,
        action: "order.cod_cancelled",
        resourceType: "order",
        resourceId: orderId,
        before: { cod_status: "pending_confirmation" },
        after: { cod_status: result.cod_status, reason },
      });
      return { status: 200, body: result };
    });
  } catch (error) {
    handleRouteError(req, res, error);
  }
}

export const AUTHENTICATE = false;
