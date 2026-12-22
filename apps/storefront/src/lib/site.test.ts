import { describe, expect, it, vi } from "vitest";
import { isProductionSite, robotsForSite } from "./site";

describe("site environment", () => {
  it("blocks indexing outside production", () => {
    vi.stubEnv("NEXT_PUBLIC_SITE_ENV", "staging");
    expect(isProductionSite()).toBe(false);
    expect(robotsForSite()).toEqual({ index: false, follow: false });
    vi.unstubAllEnvs();
  });

  it("allows indexing in production", () => {
    vi.stubEnv("NEXT_PUBLIC_SITE_ENV", "production");
    expect(isProductionSite()).toBe(true);
    expect(robotsForSite()).toBeUndefined();
    vi.unstubAllEnvs();
  });

  it("defaults to noindex when unset", () => {
    vi.stubEnv("NEXT_PUBLIC_SITE_ENV", "");
    expect(robotsForSite()).toEqual({ index: false, follow: false });
    vi.unstubAllEnvs();
  });
});
