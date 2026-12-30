import "server-only";
import type { NextRequest, NextResponse } from "next/server";
import { API_ERROR_STATUS, type ApiErrorCode } from "@klarone/shared";
import { errorResponse, requestIdFor } from "./http";

/** Typed server-side error that maps cleanly onto the standard error body. */
export class BffError extends Error {
  readonly code: ApiErrorCode;
  readonly status: number;
  readonly details?: Record<string, unknown>;

  constructor(
    code: ApiErrorCode,
    message: string,
    options: { status?: number; details?: Record<string, unknown> } = {}
  ) {
    super(message);
    this.name = "BffError";
    this.code = code;
    this.status = options.status ?? API_ERROR_STATUS[code] ?? 500;
    this.details = options.details;
  }
}

export function respondWithError(
  req: NextRequest,
  error: unknown,
  fallbackMessage = "Something went wrong. Please try again."
): NextResponse {
  if (error instanceof BffError) {
    return errorResponse(error.code, error.message, {
      status: error.status,
      requestId: requestIdFor(req),
      ...(error.details ? { details: error.details } : {}),
    });
  }
  console.error("[bff] unexpected route error", error);
  return errorResponse("SERVICE_UNAVAILABLE", fallbackMessage, {
    requestId: requestIdFor(req),
  });
}

export interface BackendFailure {
  status?: unknown;
  message?: unknown;
  code?: unknown;
  error?: { code?: unknown; message?: unknown } | string;
}

/**
 * Converts a Medusa error response into a `BffError` without leaking internal
 * details. `overrides` replaces the user-facing message for specific statuses.
 */
export function backendErrorFrom(
  res: Response,
  data: unknown,
  fallbackMessage: string,
  overrides: Partial<Record<number, string>> = {}
): BffError {
  const body = (data && typeof data === "object" ? data : {}) as BackendFailure;
  const nested = typeof body.error === "object" && body.error ? body.error : null;
  const upstreamMessage =
    (typeof nested?.message === "string" && nested.message) ||
    (typeof body.message === "string" && body.message) ||
    "";
  const message =
    overrides[res.status] ??
    (upstreamMessage.trim() ? upstreamMessage.trim() : fallbackMessage);
  if (res.status === 401) {
    return new BffError("UNAUTHORIZED", message, { status: 401 });
  }
  if (res.status === 403) {
    return new BffError("FORBIDDEN", message, { status: 403 });
  }
  if (res.status === 404) {
    return new BffError("NOT_FOUND", message, { status: 404 });
  }
  if (res.status === 409) {
    return new BffError("CONFLICT", message, { status: 409 });
  }
  if (res.status === 400) {
    return new BffError("VALIDATION_ERROR", message, { status: 400 });
  }
  if (res.status === 422) {
    return new BffError("UNPROCESSABLE", message, { status: 422 });
  }
  if (res.status === 429) {
    return new BffError("RATE_LIMITED", message, { status: 429 });
  }
  return new BffError("SERVICE_UNAVAILABLE", fallbackMessage, { status: 502 });
}

export async function readJsonSafe(res: Response): Promise<unknown> {
  const text = await res.text().catch(() => "");
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}
