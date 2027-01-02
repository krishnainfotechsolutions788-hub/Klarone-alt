import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { CheckoutError, handleRouteError } from "../../../../../lib/api";
import { getCatalogImport } from "../../../../../lib/catalog-admin";

/** GET /admin/catalog/imports/:id - import job detail + row errors. */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  try {
    const result = await getCatalogImport(req.scope, String(req.params.id));
    if (!result) throw new CheckoutError("NOT_FOUND", "Import job not found.");
    res.status(200).json(result);
  } catch (error) {
    handleRouteError(req, res, error);
  }
}

export const AUTHENTICATE = false;
