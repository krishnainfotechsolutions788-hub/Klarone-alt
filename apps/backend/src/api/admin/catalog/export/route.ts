import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { adminActorOf, writeAuditLog } from "../../../../lib/access";
import { handleRouteError } from "../../../../lib/api";
import { exportCatalogCsv } from "../../../../lib/catalog-admin";

/** GET /admin/catalog/export - download the catalog as an import-compatible CSV. */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  try {
    const actor = adminActorOf(req)!;
    const csv = await exportCatalogCsv(req.scope);
    const lineCount = Math.max(0, csv.trim().split("\n").length - 1);
    await writeAuditLog(req.scope, req, {
      actor,
      action: "catalog.exported",
      resourceType: "catalog",
      resourceId: "export",
      after: { rows: lineCount },
    });
    const filename = `klarone-catalog-${new Date().toISOString().slice(0, 10)}.csv`;
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
    res.status(200).send(csv);
  } catch (error) {
    handleRouteError(req, res, error);
  }
}

export const AUTHENTICATE = false;
