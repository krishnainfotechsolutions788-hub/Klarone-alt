import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { handleRouteError } from "../../../../lib/api";
import { getCatalogQuality } from "../../../../lib/catalog-admin";

/** GET /admin/catalog/quality?issue=&q=&limit=&offset= - catalog data-quality dashboard. */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  try {
    const query = req.query as Record<string, unknown>;
    const result = await getCatalogQuality(req.scope, {
      issue: typeof query.issue === "string" && query.issue ? query.issue : undefined,
      q: typeof query.q === "string" && query.q ? query.q : undefined,
      limit: query.limit !== undefined ? Number(query.limit) : undefined,
      offset: query.offset !== undefined ? Number(query.offset) : undefined,
    });
    res.status(200).json(result);
  } catch (error) {
    handleRouteError(req, res, error);
  }
}

export const AUTHENTICATE = false;
