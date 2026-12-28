import { createHash, randomUUID } from "node:crypto";
import type { MedusaContainer } from "@medusajs/framework/types";
import { getPg, rowsOf } from "./pg";

export interface WebhookEventRow {
  id: string;
  provider: string;
  event_id: string;
  event_type: string | null;
  payload: any;
  signature_valid: boolean;
  status: string;
  error: string | null;
  processed_at: string | Date | null;
}

export function rawBodyOf(req: any): Buffer {
  const raw = req.rawBody;
  if (Buffer.isBuffer(raw)) return raw;
  if (typeof raw === "string") return Buffer.from(raw, "utf8");
  if (raw && typeof raw === "object" && Buffer.isBuffer(raw?.data)) return raw.data as Buffer;
  return Buffer.from(JSON.stringify(req.body ?? {}), "utf8");
}

export function eventIdFrom(
  headers: Record<string, unknown>,
  headerName: string,
  payload: any,
  rawBody: Buffer
): string {
  const header = headers[headerName.toLowerCase()];
  const rawHeader = Array.isArray(header) ? header[0] : header;
  const fromHeader = typeof rawHeader === "string" ? rawHeader.trim() : "";
  if (fromHeader) return fromHeader.slice(0, 200);
  const candidate = payload?.id ?? payload?.event_id ?? payload?.eventId;
  if (typeof candidate === "string" && candidate.trim()) return candidate.trim().slice(0, 200);
  return createHash("sha256").update(rawBody).digest("hex").slice(0, 48);
}

/**
 * Stores an inbound webhook event idempotently (`DATABASE_SCHEMA.md` §5.6).
 * Duplicate `(provider, event_id)` rows are not reprocessed unless the prior
 * attempt failed and is being retried by the provider.
 */
export async function storeWebhookEvent(
  container: MedusaContainer,
  input: {
    provider: string;
    eventId: string;
    eventType: string | null;
    payload: unknown;
    signatureValid: boolean;
  }
): Promise<{ duplicate: boolean; id: string | null; status: string }> {
  const pg = getPg(container);
  const id = `whev_${randomUUID().replace(/-/g, "").slice(0, 24)}`;
  const inserted = rowsOf<{ id: string }>(
    await pg.raw(
      `insert into "webhook_event"
         (id, provider, event_id, event_type, payload, signature_valid, status)
       values (?, ?, ?, ?, ?::jsonb, ?, 'received')
       on conflict (provider, event_id) do nothing
       returning id`,
      [
        id,
        input.provider,
        input.eventId,
        input.eventType,
        JSON.stringify(input.payload ?? null),
        input.signatureValid,
      ]
    )
  );
  if (inserted.length > 0) {
    return { duplicate: false, id: inserted[0].id, status: "received" };
  }
  const existing = rowsOf<WebhookEventRow>(
    await pg.raw(
      `select id, status from "webhook_event" where provider = ? and event_id = ? limit 1`,
      [input.provider, input.eventId]
    )
  )[0];
  if (existing && existing.status === "failed") {
    await pg.raw(
      `update "webhook_event"
          set status = 'received', error = null, payload = ?::jsonb, event_type = ?,
              signature_valid = ?, updated_at = now()
        where id = ?`,
      [JSON.stringify(input.payload ?? null), input.eventType, input.signatureValid, existing.id]
    );
    return { duplicate: false, id: existing.id, status: "received" };
  }
  return {
    duplicate: true,
    id: existing?.id ?? null,
    status: existing?.status ?? "processed",
  };
}

export async function finishWebhookEvent(
  container: MedusaContainer,
  id: string,
  status: "processed" | "ignored" | "failed",
  error?: string | null
): Promise<void> {
  const pg = getPg(container);
  await pg.raw(
    `update "webhook_event"
        set status = ?, error = ?, processed_at = now(), updated_at = now()
      where id = ?`,
    [status, error ? error.slice(0, 500) : null, id]
  );
}
