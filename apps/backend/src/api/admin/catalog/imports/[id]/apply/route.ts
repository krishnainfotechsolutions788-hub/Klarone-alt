import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { adminActorOf, writeAuditLog } from "../../../../../../lib/access";
import { handleRouteError } from "../../../../../../lib/api";
import { runIdempotent } from "../../../../../../lib/idempotency";
import {
  applyCatalogImport,
  getCatalogImport,
} from "../../../../../../lib/catalog-admin";

/**
 * POST /admin/catalog/imports/:id/apply - apply validated rows.
 * New SKUs are created + enqueued for enrichment; existing SKUs are skipped
 * and reported (OD-F06 remains open for update semantics).
 */
export async function POST(req: MedusaRequest, res: MedusaResponse) {
  try {
    await runIdempotent(req, res, req.scope, "catalog_import_apply", async () => {
      const actor = adminActorOf(req)!;
      const jobId = String(req.params.id);
      const result = await applyCatalogImport(req.scope, jobId, actor.userId);
      if (!result.already_applied) {
        await writeAuditLog(req.scope, req, {
          actor,
          action: "catalog.import_applied",
          resourceType: "import_job",
          resourceId: jobId,
          before: { status: "validated" },
          after: {
            status: result.job.status,
            created: result.applied.created,
            skipped: result.applied.skipped,
            failed: result.applied.failed,
            created_product_ids: result.applied.created_product_ids,
          },
        });
      }
      const detail = await getCatalogImport(req.scope, jobId);
      return {
        status: 200,
        body: {
          job: detail?.job ?? result.job,
          applied: result.applied,
          already_applied: result.already_applied,
          row_errors: detail?.row_errors ?? [],
        },
      };
    });
  } catch (error) {
    handleRouteError(req, res, error);
  }
}

export const AUTHENTICATE = false;
