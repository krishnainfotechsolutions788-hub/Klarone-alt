import type { SubscriberArgs, SubscriberConfig } from "@medusajs/framework";
import { isValidEmail } from "@klarone/shared";
import { sendPasswordResetEmail } from "../lib/notifications";

/**
 * Sends the customer password reset link.
 *
 * Medusa's `POST /auth/customer/emailpass/reset-password` always returns 201
 * (no account enumeration) and emits `auth.password_reset` with a 15-minute
 * single-use JWT. The storefront reset page posts that token back to
 * `POST /auth/customer/emailpass/update`.
 */
export default async function passwordResetHandler({
  event,
  container,
}: SubscriberArgs<{
  entity_id?: string;
  actor_type?: string;
  token?: string;
  metadata?: Record<string, unknown>;
}>) {
  const data = event?.data ?? {};
  if (String(data.actor_type ?? "") !== "customer") return;
  const email = String(data.entity_id ?? "").trim().toLowerCase();
  const token = String(data.token ?? "");
  if (!isValidEmail(email) || !token) return;
  const base = (
    process.env.KLARONE_STOREFRONT_URL ||
    process.env.STOREFRONT_URL ||
    "http://localhost:3000"
  ).replace(/\/+$/, "");
  const url = `${base}/account/reset-password?token=${encodeURIComponent(token)}`;
  await sendPasswordResetEmail(container, { email, url });
}

export const config: SubscriberConfig = {
  event: "auth.password_reset",
};
