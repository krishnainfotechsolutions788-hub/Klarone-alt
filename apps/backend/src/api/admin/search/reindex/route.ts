import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import {
  enrichAllProducts,
  enrichProductById,
  enrichStaleProducts,
} from "../../../../lib/search-enrichment";

/**
 * POST /admin/search/reindex
 * Body: `{ scope?: "all" | "stale" | string[] | "product_ids", product_ids?: string[] }`
 * Rebuilds search documents (`SEARCH_SPEC.md` §9, §11). `all` reindexes every
 * catalog product; `stale` only pending/failed/missing rows; an array (or
 * `scope: "product_ids"`) reindexes selected product IDs.
 */
export async function POST(req: MedusaRequest, res: MedusaResponse) {
  const body = (req.body ?? {}) as Record<string, unknown>;
  const scopeRaw = body.scope;
  const productIdsRaw = body.product_ids ?? body.productIds;

  const idsFromArray = (value: unknown): string[] | null => {
    if (!Array.isArray(value)) return null;
    const ids = value.map((entry) => String(entry).trim()).filter(Boolean);
    return ids.length > 0 ? ids : null;
  };

  const explicitIds =
    idsFromArray(productIdsRaw) ??
    (Array.isArray(scopeRaw) ? idsFromArray(scopeRaw) : null);

  if (explicitIds) {
    const items: Awaited<ReturnType<typeof enrichProductById>>[] = [];
    for (const productId of explicitIds.slice(0, 200)) {
      items.push(await enrichProductById(req.scope, productId, { force: false }));
    }
    const indexed = items.filter((item) => item.indexed).length;
    res.status(200).json({
      scope: "product_ids",
      total: items.length,
      indexed,
      failed: items.length - indexed,
      embedded: items.filter((item) => item.embedding).length,
      items,
    });
    return;
  }

  const scope = String(scopeRaw ?? "stale").toLowerCase();
  if (scope === "all") {
    const report = await enrichAllProducts(req.scope, { force: false });
    res.status(200).json({ scope: "all", ...report });
    return;
  }
  if (scope === "stale") {
    const report = await enrichStaleProducts(req.scope);
    res.status(200).json({ scope: "stale", ...report });
    return;
  }
  res.status(400).json({
    error: {
      code: "VALIDATION_ERROR",
      message: 'scope must be "all", "stale", or an array of product_ids',
    },
  });
}
