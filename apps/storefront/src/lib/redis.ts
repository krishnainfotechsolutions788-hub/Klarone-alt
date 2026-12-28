import { Redis } from "@upstash/redis";
import { Ratelimit, type Duration } from "@upstash/ratelimit";

let client: Redis | null = null;
let rateLimiter: Ratelimit | null = null;
const limiters = new Map<string, Ratelimit>();

/**
 * Upstash Redis (REST) connection helpers.
 *
 * Credentials are server-only (`UPSTASH_REDIS_REST_URL` and
 * `UPSTASH_REDIS_REST_TOKEN`) and must never be exposed through `NEXT_PUBLIC_*`
 * variables. This module is intended for Server Components, Route Handlers,
 * and Server Actions only.
 */
export function isRedisConfigured(): boolean {
  return Boolean(
    process.env.UPSTASH_REDIS_REST_URL &&
      process.env.UPSTASH_REDIS_REST_TOKEN
  );
}

/**
 * Returns a lazily-created Upstash Redis client, or `null` when Redis is not
 * configured so local development and CI continue to work without it.
 */
export function getRedis(): Redis | null {
  if (!isRedisConfigured()) {
    return null;
  }

  if (!client) {
    client = Redis.fromEnv();
  }

  return client;
}

/**
 * Returns a fixed-window rate limiter (60 requests/minute per key)
 * or `null` when Redis is not configured.
 */
export function getRateLimiter(): Ratelimit | null {
  if (!isRedisConfigured()) {
    return null;
  }

  if (!rateLimiter) {
    rateLimiter = new Ratelimit({
      redis: getRedis()!,
      limiter: Ratelimit.fixedWindow(60, "1 m"),
      analytics: true,
    });
  }

  return rateLimiter;
}

/**
 * Returns a cached fixed-window limiter for a specific limit/window pair.
 * Used by checkout BFF routes (`API_SPEC.md` §10).
 */
export function getLimiter(limit: number, window: Duration): Ratelimit | null {
  if (!isRedisConfigured()) {
    return null;
  }

  const cacheKey = `${limit}:${window}`;
  let limiter = limiters.get(cacheKey);
  if (!limiter) {
    limiter = new Ratelimit({
      redis: getRedis()!,
      limiter: Ratelimit.fixedWindow(limit, window),
      analytics: true,
    });
    limiters.set(cacheKey, limiter);
  }
  return limiter;
}

/** Rate-limiter instance used by `/api/search/suggest` and other public endpoints. */
export const ratelimit = getRateLimiter();