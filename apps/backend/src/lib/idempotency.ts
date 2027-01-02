import { createHash, randomUUID } from "node:crypto";
import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import type { MedusaContainer } from "@medusajs/framework/types";
import { sendError } from "./api";
import { getPg, rowsOf } from "./pg";

/**
 * Idempotent admin mutations backed by `request_idempotency`
 * (`(scope, key)` unique). A replayed request with the same payload returns
 * the stored response; a different payload returns `409 CONFLICT`.
 */
function stableStringify(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value) ?? "null";
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(",")}]`;
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, entry]) => entry !== undefined)
    .sort(([a], [b]) => a.localeCompare(b));
  return `{${entries.map(([key, entry]) => `${JSON.stringify(key)}:${stableStringify(entry)}`).join(",")}}`;
}

export function payloadHash(value: unknown): string {
  return createHash("sha256").update(stableStringify(value)).digest("hex");
}

export function headerIdempotencyKey(req: MedusaRequest): string | null {
  const header = req.headers["idempotency-key"] ?? req.headers["x-idempotency-key"];
  const raw = Array.isArray(header) ? header[0] : header;
  const key = String(raw ?? "").trim();
  if (!key) return null;
  if (key.length < 8 || key.length > 120) return null;
  return key;
}

export interface IdempotentResult {
  status: number;
  body: Record<string, unknown>;
}

/**
 * Runs `handler` at most once per `(scope, Idempotency-Key)`.
 * Without a key the handler simply runs. The handler must throw
 * `CheckoutError` for expected failures; nothing is stored for failed calls.
 */
export async function runIdempotent(
  req: MedusaRequest,
  res: MedusaResponse,
  container: MedusaContainer,
  scope: string,
  handler: () => Promise<IdempotentResult>
): Promise<void> {
  const key = headerIdempotencyKey(req);
  if (!key) {
    const result = await handler();
    res.status(result.status).json(result.body);
    return;
  }
  const pg = getPg(container);
  const hash = payloadHash({ body: req.body ?? {}, params: req.params ?? {}, query: req.query ?? {} });
  const id = `idem_${randomUUID().replace(/-/g, "").slice(0, 24)}`;

  const inserted = rowsOf<{ id: string }>(
    await pg.raw(
      `insert into "request_idempotency" (id, scope, key, request_hash, created_at, updated_at)
       values (?, ?, ?, ?, now(), now())
       on conflict (scope, key) do nothing
       returning id`,
      [id, scope, key, hash]
    )
  );

  if (inserted.length === 0) {
    const existing = rowsOf<{
      id: string;
      request_hash: string | null;
      response_status: number | null;
      response_body: Record<string, unknown> | null;
    }>(
      await pg.raw(
        `select id, request_hash, response_status, response_body
           from "request_idempotency" where scope = ? and key = ? limit 1`,
        [scope, key]
      )
    );
    const row = existing[0];
    if (!row) {
      sendError(req, res, "INTERNAL_ERROR", "Idempotency lookup failed.");
      return;
    }
    if (row.request_hash && row.request_hash !== hash) {
      sendError(
        req,
        res,
        "CONFLICT",
        "This Idempotency-Key was already used with a different request payload.",
        { reason: "idempotency_key_reused" }
      );
      return;
    }
    if (row.response_status !== null && row.response_body !== null) {
      res.setHeader("Idempotent-Replayed", "true");
      res.status(Number(row.response_status)).json(row.response_body);
      return;
    }
    sendError(
      req,
      res,
      "CONFLICT",
      "A request with this Idempotency-Key is already in progress.",
      { reason: "idempotency_in_progress" }
    );
    return;
  }

  try {
    const result = await handler();
    await pg.raw(
      `update "request_idempotency"
          set response_status = ?, response_body = ?::jsonb, updated_at = now()
        where id = ?`,
      [result.status, JSON.stringify(result.body), id]
    );
    res.setHeader("Idempotent-Replayed", "false");
    res.status(result.status).json(result.body);
  } catch (error) {
    await pg.raw(`delete from "request_idempotency" where id = ?`, [id]).catch(() => undefined);
    throw error;
  }
}
