import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { sendError } from "./api";

interface Bucket {
  count: number;
  resetAt: number;
}

const buckets = new Map<string, Bucket>();

export function clientIp(req: MedusaRequest): string {
  const forwarded = req.headers["x-forwarded-for"];
  const raw = Array.isArray(forwarded) ? forwarded[0] : forwarded;
  const first = raw?.split(",")[0]?.trim();
  return first || req.ip || "unknown";
}

/**
 * Lightweight fixed-window in-memory rate limiter for the backend internal
 * store routes (`API_SPEC.md` §10). The storefront BFF also rate-limits with
 * Upstash Redis when configured; this protects the backend directly.
 */
export function enforceRateLimit(
  req: MedusaRequest,
  res: MedusaResponse,
  options: { name: string; limit: number; windowMs?: number; identifier?: string }
): boolean {
  const windowMs = options.windowMs ?? 60_000;
  const key = `${options.name}:${options.identifier ?? clientIp(req)}`;
  const now = Date.now();
  let bucket = buckets.get(key);
  if (!bucket || bucket.resetAt <= now) {
    bucket = { count: 0, resetAt: now + windowMs };
    buckets.set(key, bucket);
  }
  bucket.count += 1;
  if (buckets.size > 5000) {
    for (const [entryKey, entry] of buckets) {
      if (entry.resetAt <= now) buckets.delete(entryKey);
    }
  }
  if (bucket.count > options.limit) {
    const retryAfter = Math.max(1, Math.ceil((bucket.resetAt - now) / 1000));
    res.setHeader("Retry-After", String(retryAfter));
    sendError(
      req,
      res,
      "RATE_LIMITED",
      "Too many requests. Please wait a moment and try again.",
      { retry_after_seconds: retryAfter },
      429
    );
    return false;
  }
  return true;
}
