import { afterEach, describe, expect, it, vi } from "vitest";
import { getRedis, isRedisConfigured } from "./redis";

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("Upstash Redis configuration", () => {
  it("returns a client when both REST variables are set", () => {
    vi.stubEnv("UPSTASH_REDIS_REST_URL", "https://example.upstash.io");
    vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", "test-token");

    expect(isRedisConfigured()).toBe(true);
    expect(getRedis()).not.toBeNull();
  });

  it("returns null when the URL is missing", () => {
    vi.stubEnv("UPSTASH_REDIS_REST_URL", "");
    vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", "test-token");

    expect(isRedisConfigured()).toBe(false);
    expect(getRedis()).toBeNull();
  });

  it("returns null when the token is missing", () => {
    vi.stubEnv("UPSTASH_REDIS_REST_URL", "https://example.upstash.io");
    vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", "");

    expect(isRedisConfigured()).toBe(false);
    expect(getRedis()).toBeNull();
  });
});
