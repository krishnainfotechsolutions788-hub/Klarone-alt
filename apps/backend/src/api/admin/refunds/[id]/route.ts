import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { CheckoutError, handleRouteError } from "../../../../lib/api";
import { getRefundDetailById, serializeRefund } from "../../../../lib/refunds";

/** GET /admin/refunds/:id - refund detail. */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  try {
    const row = await getRefundDetailById(req.scope, String(req.params.id));
    if (!row) throw new CheckoutError("NOT_FOUND", "Refund not found.");
    res.status(200).json({
      refund: { ...serializeRefund(row), order_email: row.order_email ?? null },
    });
  } catch (error) {
    handleRouteError(req, res, error);
  }
}

export const AUTHENTICATE = false;
