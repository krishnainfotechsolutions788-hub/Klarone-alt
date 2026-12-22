/**
 * Site environment helpers. Staging (and any non-production environment)
 * must never be indexed (`TECH_SPEC.md` §6.1, `IMPLEMENTATION_PLAN.md` Phase 1).
 */
export function isProductionSite(): boolean {
  return process.env.NEXT_PUBLIC_SITE_ENV === "production";
}

export function robotsForSite():
  | { index: boolean; follow: boolean }
  | undefined {
  return isProductionSite() ? undefined : { index: false, follow: false };
}
