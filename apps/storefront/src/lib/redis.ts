import { Redis } from "@upstash/redis";

let client: Redis | null = null;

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
