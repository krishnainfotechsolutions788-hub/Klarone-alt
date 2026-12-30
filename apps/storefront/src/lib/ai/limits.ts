import "server-only";
import type { NextRequest } from "next/server";
import { getLimiter, getRedis } from "@/lib/redis";
import { clientIp } from "@/lib/server/http";

export interface RateLimitOutcome {
  limited: boolean
  retryAfterSeconds?: number
}

/**
 * Upstash fixed-window limiter for AI endpoints using the `rl:ai:*` key
 * prefix (`API_SPEC.md` §10). Falls open when Redis is not configured, like the
 * rest of the app; the backend still applies its own in-memory limits.
 */
export async function enforceAiRateLimit(
  req: NextRequest,
  name: string,
  limit: number,
  window: `${number} ${"s" | "m" | "h" | "d"}`
): Promise<RateLimitOutcome> {
  const limiter = getLimiter(limit, window);
  if (!limiter) return { limited: false };
  try {
    const { success, reset } = await limiter.limit(`rl:ai:${name}:${clientIp(req)}`);
    if (success) return { limited: false };
    return {
      limited: true,
      retryAfterSeconds: Math.max(1, Math.ceil((reset - Date.now()) / 1000)),
    };
  } catch (error) {
    console.warn(`[ai-rate-limit] ${name} skipped`, error);
    return { limited: false };
  }
}

/** IST calendar day (`YYYY-MM-DD`) shared with backend `ai_usage_daily`. */
export function istDayString(date: Date = new Date()): string {
  const ist = new Date(date.getTime() + 5.5 * 60 * 60 * 1000);
  return ist.toISOString().slice(0, 10);
}

const USAGE_TTL_SECONDS = 2 * 24 * 60 * 60;

function usageKey(day: string, field: "tokens" | "cost"): string {
  return `ai:usage:${day}:${field}`;
}

export async function readAiUsageCounters(
  day = istDayString()
): Promise<{ tokens: number; costMicros: number }> {
  const redis = getRedis();
  if (!redis) return { tokens: 0, costMicros: 0 };
  try {
    const [tokens, costMicros] = await Promise.all([
      redis.get<number>(usageKey(day, "tokens")),
      redis.get<number>(usageKey(day, "cost")),
    ]);
    return {
      tokens: Math.max(0, Number(tokens) || 0),
      costMicros: Math.max(0, Number(costMicros) || 0),
    };
  } catch (error) {
    console.warn("[ai-usage] redis read skipped", error);
    return { tokens: 0, costMicros: 0 };
  }
}

export async function bumpAiUsageCounters(
  day: string,
  tokens: number,
  costMicros: number
): Promise<void> {
  const redis = getRedis();
  if (!redis) return;
  const safeTokens = Math.max(0, Math.round(tokens));
  const safeCost = Math.max(0, Math.round(costMicros));
  if (safeTokens === 0 && safeCost === 0) return;
  try {
    const pipeline = redis.pipeline();
    if (safeTokens > 0) {
      pipeline.incrby(usageKey(day, "tokens"), safeTokens);
      pipeline.expire(usageKey(day, "tokens"), USAGE_TTL_SECONDS);
    }
    if (safeCost > 0) {
      pipeline.incrby(usageKey(day, "cost"), safeCost);
      pipeline.expire(usageKey(day, "cost"), USAGE_TTL_SECONDS);
    }
    await pipeline.exec();
  } catch (error) {
    console.warn("[ai-usage] redis write skipped", error);
  }
}
