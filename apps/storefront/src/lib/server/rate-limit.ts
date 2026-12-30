import "server-only";
import type { NextRequest, NextResponse } from "next/server";
import { getLimiter } from "@/lib/redis";
import { clientIp, errorResponse, requestIdFor } from "./http";

type RateWindow = `${number} ${"s" | "m" | "h" | "d"}`;

function rateLimitedResponse(req: NextRequest, reset: number): NextResponse {
  const retryAfter = Math.max(1, Math.ceil((reset - Date.now()) / 1000));
  return errorResponse("RATE_LIMITED", "Too many requests. Please try again shortly.", {
    status: 429,
    requestId: requestIdFor(req),
    headers: { "Retry-After": String(retryAfter) },
  });
}

/**
 * Applies a fixed-window Upstash rate limit when Redis is configured. Local dev
 * and CI without Upstash skip limiting (backend also enforces its own limits).
 * Returns a `429` response with `Retry-After` when the limit is exceeded.
 */
export async function enforceRateLimit(
  req: NextRequest,
  name: string,
  limit: number,
  window: RateWindow = "1 m"
): Promise<NextResponse | null> {
  const limiter = getLimiter(limit, window);
  if (!limiter) return null;

  try {
    const { success, reset } = await limiter.limit(`klarone:${name}:${clientIp(req)}`);
    if (success) return null;
    return rateLimitedResponse(req, reset);
  } catch (error) {
    // Do not take checkout down if the rate-limit store is unreachable.
    console.warn(`[rate-limit] ${name} skipped`, error);
    return null;
  }
}

/**
 * Auth limits (`API_SPEC.md` §10): login/register/forgot-password are limited
 * per IP and per email using the `rl:auth:*` key prefix. Both keys are checked;
 * the first exhausted key produces a `429` with `Retry-After`.
 */
export async function enforceAuthRateLimit(
  req: NextRequest,
  name: "login" | "register" | "forgot-password" | "reset-password" | "verify-email",
  options: { email?: string | null; limit?: number; window?: RateWindow } = {}
): Promise<NextResponse | null> {
  const limit = options.limit ?? 10;
  const window = options.window ?? "1 m";
  const limiter = getLimiter(limit, window);
  if (!limiter) return null;

  const keys = [`rl:auth:${name}:ip:${clientIp(req)}`];
  const email = options.email?.trim().toLowerCase();
  if (email) keys.push(`rl:auth:${name}:email:${email}`);

  try {
    for (const key of keys) {
      const { success, reset } = await limiter.limit(key);
      if (!success) return rateLimitedResponse(req, reset);
    }
    return null;
  } catch (error) {
    console.warn(`[rate-limit] auth:${name} skipped`, error);
    return null;
  }
}
