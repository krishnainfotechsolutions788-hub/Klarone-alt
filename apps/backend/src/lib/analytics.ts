import type { MedusaContainer } from "@medusajs/framework/types";

/**
 * Server-side purchase analytics baseline (`IMPLEMENTATION_PLAN.md` Phase 4).
 * Always writes a structured log line; forwards to PostHog and GA4 Measurement
 * Protocol only when their env vars are configured. Never blocks or throws.
 */
export async function trackPurchase(input: {
  orderId: string;
  amountPaise: number;
  paymentMethod: "prepaid" | "cod";
  email: string;
  currency?: string;
}): Promise<void> {
  const payload = {
    event: "purchase",
    order_id: input.orderId,
    amount_paise: input.amountPaise,
    payment_method: input.paymentMethod,
    currency: input.currency ?? "INR",
    timestamp: new Date().toISOString(),
  };
  console.log(`[analytics] ${JSON.stringify(payload)}`);

  const tasks: Promise<unknown>[] = [];
  const posthogKey = process.env.POSTHOG_API_KEY?.trim();
  if (posthogKey) {
    const host = (process.env.POSTHOG_HOST?.trim() || "https://us.i.posthog.com").replace(
      /\/+$/,
      ""
    );
    tasks.push(
      fetch(`${host}/capture/`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          api_key: posthogKey,
          event: "purchase",
          distinct_id: input.email || input.orderId,
          properties: payload,
        }),
      }).catch(() => undefined)
    );
  }
  const gaMeasurementId = process.env.GA4_MEASUREMENT_ID?.trim();
  const gaSecret = process.env.GA4_API_SECRET?.trim();
  if (gaMeasurementId && gaSecret) {
    const url = `https://www.google-analytics.com/mp/collect?measurement_id=${encodeURIComponent(
      gaMeasurementId
    )}&api_secret=${encodeURIComponent(gaSecret)}`;
    tasks.push(
      fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          client_id: input.orderId,
          events: [
            {
              name: "purchase",
              params: {
                transaction_id: input.orderId,
                value: input.amountPaise / 100,
                currency: "INR",
                payment_type: input.paymentMethod,
              },
            },
          ],
        }),
      }).catch(() => undefined)
    );
  }
  if (tasks.length > 0) {
    await Promise.allSettled(tasks);
  }
}
