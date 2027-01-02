import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { adminActorOf, writeAuditLog } from "../../../../lib/access";
import { CheckoutError, bodyOf, handleRouteError } from "../../../../lib/api";
import { runIdempotent } from "../../../../lib/idempotency";
import {
  enrichAllProducts,
  enrichProductById,
  enrichStaleProducts,
} from "../../../../lib/search-enrichment";

/**
 * POST /admin/search/reindex
 * Body: `{ scope?: "all" | "stale" | string[] | "product_ids", product_ids?: string[] }`
 * Rebuilds search documents (`SEARCH_SPEC.md` 9, 11). `all` reindexes every
 * catalog product; `stale` only pending/failed/missing rows; an array (or
 * `scope: "product_ids"`) reindexes selected product IDs.
 */
export async function POST(req: MedusaRequest, res: MedusaResponse) {
  try {
    await runIdempotent(req, res, req.scope, "search_reindex", async () => {
      const body = bodyOf(req);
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

      const actor = adminActorOf(req)!;
      if (explicitIds) {
        const items: Awaited<ReturnType<typeof enrichProductById>>[] = [];
        for (const productId of explicitIds.slice(0, 200)) {
          items.push(await enrichProductById(req.scope, productId, { force: false }));
        }
        const indexed = items.filter((item) => item.indexed).length;
        const result = {
          scope: "product_ids",
          total: items.length,
          indexed,
          failed: items.length - indexed,
          embedded: items.filter((item) => item.embedding).length,
          items,
        };
        await writeAuditLog(req.scope, req, {
          actor,
          action: "search.reindexed",
          resourceType: "search_index",
          resourceId: "product_ids",
          after: {
            scope: result.scope,
            total: result.total,
            indexed: result.indexed,
            failed: result.failed,
            product_ids: explicitIds.slice(0, 200),
          },
        });
        return { status: 200, body: result };
      }

      const scope = String(scopeRaw ?? "stale").toLowerCase();
      if (scope === "all") {
        const report = await enrichAllProducts(req.scope, { force: false });
        await writeAuditLog(req.scope, req, {
          actor,
          action: "search.reindexed",
          resourceType: "search_index",
          resourceId: "all",
          after: {
            scope: "all",
            total: report.total,
            indexed: report.indexed,
            embedded: report.embedded,
            failed: report.failed,
          },
        });
        return { status: 200, body: { scope: "all", ...report } };
      }
      if (scope === "stale") {
        const report = await enrichStaleProducts(req.scope);
        await writeAuditLog(req.scope, req, {
          actor,
          action: "search.reindexed",
          resourceType: "search_index",
          resourceId: "stale",
          after: {
            scope: "stale",
            total: report.total,
            indexed: report.indexed,
            embedded: report.embedded,
            failed: report.failed,
          },
        });
        return { status: 200, body: { scope: "stale", ...report } };
      }
      throw new CheckoutError(
        "VALIDATION_ERROR",
        'scope must be "all", "stale", or an array of product_ids',
        { field: "scope" }
      );
    });
  } catch (error) {
    handleRouteError(req, res, error);
  }
}

export const AUTHENTICATE = false;
