import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { adminActorOf, writeAuditLog } from "../../../../../lib/access";
import { bodyOf, handleRouteError } from "../../../../../lib/api";
import { syncCodRemittances } from "../../../../../lib/remittances";

/**
 * POST /admin/cod/remittances/sync - sync Shiprocket remittance batches.
 * Accepts `{ batches: [...] }` to import provider rows; in mock/non-production
 * mode without batches, delivered COD orders not yet batched are grouped into
 * deterministic mock remittances.
 */
export async function POST(req: MedusaRequest, res: MedusaResponse) {
  try {
    const actor = adminActorOf(req)!;
    const body = bodyOf(req);
    const batches = Array.isArray(body.batches) ? (body.batches as any[]) : undefined;
    const result = await syncCodRemittances(req.scope, { batches });
    await writeAuditLog(req.scope, req, {
      actor,
      action: "cod.remittances_synced",
      resourceType: "cod_remittance",
      resourceId: "sync",
      after: {
        synced: result.synced,
        created: result.created,
        updated: result.updated,
        mode: result.mode,
        unmatched_orders: result.unmatched_orders,
      },
    });
    res.status(200).json(result);
  } catch (error) {
    handleRouteError(req, res, error);
  }
}

export const AUTHENTICATE = false;
