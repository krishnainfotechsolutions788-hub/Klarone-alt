import { timingSafeEqual } from "node:crypto";
import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";

/**
 * Verifies the shared `x-klarone-internal-key` header used between the
 * storefront server and internal Medusa store routes (`API_SPEC.md` §3, §5).
 * The key never reaches the browser. Fails closed when the env var is unset.
 */
export function requireInternalKey(req: MedusaRequest, res: MedusaResponse): boolean {
  const expected = process.env.KLARONE_INTERNAL_KEY ?? "";
  const header = req.headers["x-klarone-internal-key"];
  const provided = Array.isArray(header) ? header[0] : header;
  const a = Buffer.from(expected);
  const b = Buffer.from(provided ?? "");
  const valid = a.length > 0 && a.length === b.length && timingSafeEqual(a, b);
  if (!valid) {
    res.status(401).json({
      error: { code: "UNAUTHORIZED", message: "Invalid or missing internal key" },
    });
    return false;
  }
  return true;
}
