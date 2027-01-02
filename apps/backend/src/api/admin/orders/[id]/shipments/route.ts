import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { adminActorOf, writeAuditLog } from "../../../../../lib/access";
import { bodyOf, handleRouteError } from "../../../../../lib/api";
import { runIdempotent } from "../../../../../lib/idempotency";
import { createShipmentForOrder } from "../../../../../lib/shiprocket";

/**
 * POST /admin/orders/:id/shipments - create a Shiprocket shipment (label +
 * pickup) + Medusa fulfillment. Live Shiprocket when credentials exist,
 * deterministic mock otherwise. Supports `Idempotency-Key`.
 */
export async function POST(req: MedusaRequest, res: MedusaResponse) {
  try {
    await runIdempotent(req, res, req.scope, "order_shipment_create", async () => {
      const actor = adminActorOf(req)!;
      const orderId = String(req.params.id);
      const shipment = await createShipmentForOrder(req.scope, {
        orderId,
        actorUserId: actor.userId,
        extra: bodyOf(req),
      });
      await writeAuditLog(req.scope, req, {
        actor,
        action: "order.shipment_created",
        resourceType: "order",
        resourceId: orderId,
        after: {
          shipment_id: shipment.shipment_id,
          awb: shipment.awb,
          courier: shipment.courier,
          mock: shipment.mock,
          fulfillment_id: shipment.fulfillment_id,
        },
      });
      return { status: 201, body: { order_id: orderId, shipment } };
    });
  } catch (error) {
    handleRouteError(req, res, error);
  }
}

export const AUTHENTICATE = false;
