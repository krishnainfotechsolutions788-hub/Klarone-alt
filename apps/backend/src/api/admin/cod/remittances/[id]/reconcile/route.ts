import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { adminActorOf, writeAuditLog } from "../../../../../../lib/access";
import { CheckoutError, bodyOf, handleRouteError } from "../../../../../../lib/api";
import { runIdempotent } from "../../../../../../lib/idempotency";
import { reconcileCodRemittance } from "../../../../../../lib/remittances";

/**
 * POST /admin/cod/remittances/:id/reconcile
 * Body `{ order_ids: [], amounts_paise: { [orderId]: paise } }`. Matches the
 * batch to delivered COD orders; amounts must equal the remittance amount.
 */
export async function POST(req: MedusaRequest, res: MedusaResponse) {
  try {
    await runIdempotent(req, res, req.scope, "cod_remittance_reconcile", async () => {
      const actor = adminActorOf(req)!;
      const remittanceId = String(req.params.id);
      const body = bodyOf(req);
      if (!Array.isArray(body.order_ids)) {
        throw new CheckoutError("VALIDATION_ERROR", "order_ids must be an array.", {
          field: "order_ids",
        });
      }
      let amounts: Record<string, number> | undefined;
      if (body.amounts_paise !== undefined) {
        if (
          !body.amounts_paise ||
          typeof body.amounts_paise !== "object" ||
          Array.isArray(body.amounts_paise)
        ) {
          throw new CheckoutError("VALIDATION_ERROR", "amounts_paise must be an object.", {
            field: "amounts_paise",
          });
        }
        amounts = body.amounts_paise as Record<string, number>;
      }
      const result = await reconcileCodRemittance(req.scope, {
        remittanceId,
        orderIds: body.order_ids as string[],
        amounts,
        actorUserId: actor.userId,
      });
      if (!result.already_reconciled) {
        await writeAuditLog(req.scope, req, {
          actor,
          action: "cod.remittance_reconciled",
          resourceType: "cod_remittance",
          resourceId: remittanceId,
          before: { status: "received" },
          after: {
            status: "reconciled",
            order_ids: result.remittance.orders.map((entry) => entry.order_id),
            amount_paise: result.remittance.amount_paise,
          },
        });
      }
      return { status: 200, body: result as unknown as Record<string, unknown> };
    });
  } catch (error) {
    handleRouteError(req, res, error);
  }
}

export const AUTHENTICATE = false;
