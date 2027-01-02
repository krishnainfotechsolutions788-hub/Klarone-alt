import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { adminActorOf, writeAuditLog } from "../../../../../../lib/access";
import { handleRouteError } from "../../../../../../lib/api";
import { runIdempotent } from "../../../../../../lib/idempotency";
import { enrichProductAdmin } from "../../../../../../lib/catalog-admin";

/** POST /admin/catalog/products/:id/enrich - re-run enrichment + re-index. */
export async function POST(req: MedusaRequest, res: MedusaResponse) {
  try {
    await runIdempotent(req, res, req.scope, "catalog_product_enrich", async () => {
      const actor = adminActorOf(req)!;
      const productId = String(req.params.id);
      const result = await enrichProductAdmin(req.scope, productId);
      await writeAuditLog(req.scope, req, {
        actor,
        action: "catalog.product_enriched",
        resourceType: "product",
        resourceId: productId,
        after: result,
      });
      return { status: 200, body: result };
    });
  } catch (error) {
    handleRouteError(req, res, error);
  }
}

export const AUTHENTICATE = false;
