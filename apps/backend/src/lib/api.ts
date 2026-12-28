import { randomUUID } from "node:crypto";
import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { API_ERROR_STATUS, errorBody, type ApiErrorCode } from "@klarone/shared";

/** Stable request id echoed in error bodies and the `x-request-id` header. */
export function getRequestId(req: MedusaRequest): string {
  const header = req.headers["x-request-id"];
  const incoming = Array.isArray(header) ? header[0] : header;
  if (incoming && /^[a-zA-Z0-9._-]{6,80}$/.test(incoming)) return incoming;
  return `req_${randomUUID().replace(/-/g, "").slice(0, 24)}`;
}

export function sendError(
  req: MedusaRequest,
  res: MedusaResponse,
  code: ApiErrorCode,
  message: string,
  details?: Record<string, unknown>,
  statusOverride?: number
): void {
  const requestId = getRequestId(req);
  const status = statusOverride ?? API_ERROR_STATUS[code] ?? 500;
  res.setHeader("x-request-id", requestId);
  res.status(status).json(errorBody(code, message, requestId, details));
}

/** Great for expected user-facing failures; thrown errors are caught per route. */
export class CheckoutError extends Error {
  code: ApiErrorCode;
  details?: Record<string, unknown>;
  status?: number;

  constructor(
    code: ApiErrorCode,
    message: string,
    details?: Record<string, unknown>,
    status?: number
  ) {
    super(message);
    this.name = "CheckoutError";
    this.code = code;
    this.details = details;
    this.status = status;
  }
}

export function handleRouteError(req: MedusaRequest, res: MedusaResponse, error: unknown): void {
  if (error instanceof CheckoutError) {
    sendError(req, res, error.code, error.message, error.details, error.status);
    return;
  }
  const message = error instanceof Error ? error.message : "Unexpected error";
  // Medusa domain errors (validation/not found) are exposed as client errors.
  const anyError = error as { type?: string; message?: string };
  if (anyError?.type === "not_found") {
    sendError(req, res, "NOT_FOUND", anyError.message ?? "Not found");
    return;
  }
  if (anyError?.type === "invalid_data" || anyError?.type === "duplicate_error") {
    sendError(req, res, "VALIDATION_ERROR", anyError.message ?? "Invalid request");
    return;
  }
  console.error(`[checkout] internal error request_id=${getRequestId(req)}`, error);
  sendError(req, res, "INTERNAL_ERROR", "Something went wrong. Please try again.", {
    reason: message.slice(0, 200),
  });
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

export function bodyOf(req: MedusaRequest): Record<string, unknown> {
  return isRecord(req.body) ? (req.body as Record<string, unknown>) : {};
}

export function stringField(
  record: Record<string, unknown>,
  key: string
): string | undefined {
  const value = record[key];
  return typeof value === "string" ? value : undefined;
}

export function idempotencyKeyFrom(req: MedusaRequest): string | null {
  const header = req.headers["idempotency-key"] ??
    req.headers["x-idempotency-key"];
  const raw = Array.isArray(header) ? header[0] : header;
  const body = bodyOf(req);
  const fromBody = stringField(body, "idempotency_key");
  const key = (raw ?? fromBody ?? "").trim();
  if (!key) return null;
  if (key.length < 8 || key.length > 120) return null;
  return key;
}
