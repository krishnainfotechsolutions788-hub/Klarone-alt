import { NextRequest } from "next/server";
import { enforceRateLimit } from "@/lib/server/rate-limit";
import {
  errorResponse,
  proxyInternal,
  readJsonObject,
  requestIdFor,
} from "@/lib/server/http";

export const dynamic = "force-dynamic";

/**
 * POST /api/checkout/prepaid/verify
 * Browser payment callback: forwards to backend signature verification and
 * idempotent order completion. Rate-limited 30/min per IP.
 */
export async function POST(req: NextRequest) {
  const limited = await enforceRateLimit(req, "checkout_verify", 30);
  if (limited) return limited;

  const body = await readJsonObject(req);
  if (!body) {
    return errorResponse("VALIDATION_ERROR", "Incomplete payment verification payload.", {
      requestId: requestIdFor(req),
    });
  }

  return proxyInternal(req, "/store/checkout/prepaid/verify", {
    method: "POST",
    body,
    // Completion runs order workflows and possibly an auto-refund.
    timeoutMs: 120000,
  });
}
