import "server-only";
import type { NextRequest, NextResponse } from "next/server";
import { getLimiter } from "@/lib/redis";
import { clientIp, errorResponse, requestIdFor } from "./http";

/**
 * Applies a fixed-window Upstash rate limit when Redis is configured. Local dev
 * and CI without Upstash skip limiting (backend also enforces its own limits).
 * Returns a `429` response with `Retry-After` when the limit is exceeded.
 */
export async function enforceRateLimit(
  req: NextRequest,
  name: string,
  limit: number,
  window: `${number} ${"s" | "m" | "h" | "d"}` = "1 m"
): Promise<NextResponse | null> {
  const limiter = getLimiter(limit, window);
  if (!limiter) return null;

  try {
    const { success, reset } = await limiter.limit(`klarone:${name}:${clientIp(req)}`);
    if (success) return null;
    const retryAfter = Math.max(1, Math.ceil((reset - Date.now()) / 1000));
    return errorResponse("RATE_LIMITED", "Too many requests. Please try again shortly.", {
      status: 429,
      requestId: requestIdFor(req),
      headers: { "Retry-After": String(retryAfter) },
    });
  } catch (error) {
    // Do not take checkout down if the rate-limit store is unreachable.
    console.warn(`[rate-limit] ${name} skipped`, error);
    return null;
  }
}
