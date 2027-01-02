import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { adminActorOf, writeAuditLog } from "../../../../../../lib/access";
import { bodyOf, handleRouteError } from "../../../../../../lib/api";
import { updateProductRefurbProfile } from "../../../../../../lib/catalog-admin";

/** PATCH /admin/catalog/products/:id/refurb-profile - edit product-level refurb fields. */
export async function PATCH(req: MedusaRequest, res: MedusaResponse) {
  try {
    const actor = adminActorOf(req)!;
    const productId = String(req.params.id);
    const result = await updateProductRefurbProfile(
      req.scope,
      productId,
      bodyOf(req),
      actor.userId
    );
    await writeAuditLog(req.scope, req, {
      actor,
      action: "catalog.product_profile_updated",
      resourceType: "product",
      resourceId: productId,
      before: result.before,
      after: result.after,
    });
    res.status(200).json({ profile: result.after });
  } catch (error) {
    handleRouteError(req, res, error);
  }
}

export const AUTHENTICATE = false;
