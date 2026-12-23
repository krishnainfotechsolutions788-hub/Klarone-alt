import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { loadCatalog } from "../../../../../lib/catalog-reader";
import { requireInternalKey } from "../../../../../lib/internal-key";

/**
 * GET /store/refurb/products/:handle (internal)
 * Returns one product with its refurb info and the grade definitions.
 */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  if (!requireInternalKey(req, res)) return;
  const handle = req.params.handle as string;
  const catalog = await loadCatalog(req.scope, { handle });
  const product = catalog.products[0];
  if (!product) {
    res.status(404).json({
      error: { code: "NOT_FOUND", message: `No product found for handle "${handle}"` },
    });
    return;
  }
  res.status(200).json({ product, grades: catalog.grades });
}
