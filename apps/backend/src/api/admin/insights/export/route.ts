import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { adminActorOf, writeAuditLog } from "../../../../lib/access";
import { handleRouteError } from "../../../../lib/api";
import { exportInsightsCsv, parseInsightsRange } from "../../../../lib/insights";

/** GET /admin/insights/export?type=&from=&to= - aggregate CSV export (no PII). */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  try {
    const query = req.query as Record<string, unknown>;
    const range = parseInsightsRange(query.from, query.to, 30);
    const result = await exportInsightsCsv(req.scope, query.type, range);
    const actor = adminActorOf(req)!;
    await writeAuditLog(req.scope, req, {
      actor,
      action: "insights.exported",
      resourceType: "insights",
      resourceId: result.type,
      after: {
        type: result.type,
        row_count: result.row_count,
        from: range.from.toISOString(),
        to: range.to.toISOString(),
      },
    });
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", `attachment; filename="${result.filename}"`);
    res.status(200).send(result.csv);
  } catch (error) {
    handleRouteError(req, res, error);
  }
}

export const AUTHENTICATE = false;
