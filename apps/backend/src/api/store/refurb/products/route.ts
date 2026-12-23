import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { loadCatalog } from "../../../../lib/catalog-reader";
import { requireInternalKey } from "../../../../lib/internal-key";

/**
 * GET /store/refurb/products (internal)
 * Returns the storefront catalog feed: Medusa products merged with `refurb`
 * profile/grade data and live stock availability. Requires
 * `x-klarone-internal-key`. Money is integer paise.
 */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  if (!requireInternalKey(req, res)) return;
  const catalog = await loadCatalog(req.scope);
  res.status(200).json(catalog);
}
