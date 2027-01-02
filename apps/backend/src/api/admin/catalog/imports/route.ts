import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { adminActorOf, writeAuditLog } from "../../../../lib/access";
import { CheckoutError, handleRouteError, isRecord, stringField } from "../../../../lib/api";
import { runIdempotent } from "../../../../lib/idempotency";
import {
  createCatalogImportJob,
  listCatalogImports,
} from "../../../../lib/catalog-admin";

/** GET /admin/catalog/imports?limit=&offset= - import job history. */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  try {
    const query = req.query as Record<string, unknown>;
    const result = await listCatalogImports(req.scope, {
      limit: query.limit !== undefined ? Number(query.limit) : undefined,
      offset: query.offset !== undefined ? Number(query.offset) : undefined,
    });
    res.status(200).json(result);
  } catch (error) {
    handleRouteError(req, res, error);
  }
}

/**
 * POST /admin/catalog/imports - validate a CSV import.
 * Body: `{ csv_text, file_object_key? }` (raw text/csv body also accepted).
 */
export async function POST(req: MedusaRequest, res: MedusaResponse) {
  try {
    await runIdempotent(req, res, req.scope, "catalog_import_create", async () => {
      const actor = adminActorOf(req)!;
      const rawBody = (req as any).body;
      const body = isRecord(rawBody) ? rawBody : {};
      const csvText =
        typeof body.csv_text === "string"
          ? body.csv_text
          : typeof body.csv === "string"
            ? body.csv
            : typeof rawBody === "string"
              ? rawBody
              : "";
      if (!csvText.trim()) {
        throw new CheckoutError("VALIDATION_ERROR", "csv_text is required.", {
          field: "csv_text",
        });
      }
      const fileObjectKey = stringField(body, "file_object_key") ?? null;
      const result = await createCatalogImportJob(req.scope, {
        csvText,
        fileObjectKey,
        actorUserId: actor.userId,
      });
      await writeAuditLog(req.scope, req, {
        actor,
        action: "catalog.import_created",
        resourceType: "import_job",
        resourceId: result.job.id,
        after: {
          status: result.job.status,
          total_rows: result.job.total_rows,
          valid_rows: result.job.valid_rows,
          error_rows: result.job.error_rows,
        },
      });
      return { status: 201, body: result };
    });
  } catch (error) {
    handleRouteError(req, res, error);
  }
}

export const AUTHENTICATE = false;
