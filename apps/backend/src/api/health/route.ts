import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"

/**
 * Liveness endpoint monitored by Better Stack (`IMPLEMENTATION_PLAN.md` Phase 1).
 * Intentionally has no database dependency; readiness checks are added with the
 * first module migrations.
 */
export async function GET(_req: MedusaRequest, res: MedusaResponse) {
  res.status(200).json({
    status: "ok",
    service: "klarone-backend",
    version: "0.1.0",
    timestamp: new Date().toISOString(),
  })
}
