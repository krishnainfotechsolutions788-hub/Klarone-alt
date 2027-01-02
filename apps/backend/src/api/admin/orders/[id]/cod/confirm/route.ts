import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { adminActorOf, writeAuditLog } from "../../../../../../lib/access";
import { handleRouteError } from "../../../../../../lib/api";
import { runIdempotent } from "../../../../../../lib/idempotency";
import { confirmCodOrderAdmin } from "../../../../../../lib/ops";

/** POST /admin/orders/:id/cod/confirm - confirm a COD order (issues invoice). */
export async function POST(req: MedusaRequest, res: MedusaResponse) {
  try {
    await runIdempotent(req, res, req.scope, "order_cod_confirm", async () => {
      const actor = adminActorOf(req)!;
      const orderId = String(req.params.id);
      const result = await confirmCodOrderAdmin(req.scope, orderId, actor.userId);
      await writeAuditLog(req.scope, req, {
        actor,
        action: "order.cod_confirmed",
        resourceType: "order",
        resourceId: orderId,
        before: { cod_status: "pending_confirmation" },
        after: {
          cod_status: "confirmed",
          invoice_number: (result.invoice as any)?.invoice_number ?? null,
        },
      });
      return { status: 200, body: result };
    });
  } catch (error) {
    handleRouteError(req, res, error);
  }
}

export const AUTHENTICATE = false;
