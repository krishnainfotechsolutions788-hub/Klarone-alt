declare global {
  interface Window {
    dataLayer?: unknown[];
    posthog?: {
      capture?: (event: string, properties?: Record<string, unknown>) => void;
    };
  }
}

/**
 * Client analytics bridge (`TECH_SPEC.md` §analytics): pushes GA4-style events
 * to `dataLayer` and forwards to PostHog when its snippet is present. GA4/PostHog
 * scripts + consent gating land in Phase 9; until then this is a safe no-op.
 */
export function trackClientEvent(
  event: string,
  properties: Record<string, unknown> = {}
): void {
  if (typeof window === "undefined") return;
  try {
    window.dataLayer = window.dataLayer ?? [];
    window.dataLayer.push({ event, ...properties });
  } catch {
    // analytics must never break checkout
  }
  try {
    window.posthog?.capture?.(event, properties);
  } catch {
    // ignore
  }
}

export function trackPurchaseOnce(
  orderId: string,
  properties: Record<string, unknown>
): void {
  if (typeof window === "undefined") return;
  const key = `klarone_purchase_tracked:${orderId}`;
  try {
    if (window.sessionStorage.getItem(key)) return;
    window.sessionStorage.setItem(key, "1");
  } catch {
    // private mode: still track once per render call
  }
  trackClientEvent("purchase", { transaction_id: orderId, ...properties });
}
