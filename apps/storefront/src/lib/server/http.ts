import "server-only";
import { randomUUID } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { API_ERROR_STATUS, type ApiErrorBody, type ApiErrorCode } from "@klarone/shared";

export interface BackendConfig {
  url: string;
  publishableKey: string;
  internalKey: string;
}

export function getBackendConfig(): BackendConfig | null {
  const url = process.env.MEDUSA_BACKEND_URL?.replace(/\/+$/, "");
  const publishableKey = process.env.MEDUSA_PUBLISHABLE_KEY;
  const internalKey = process.env.KLARONE_INTERNAL_KEY;
  if (!url || !publishableKey || !internalKey) {
    return null;
  }
  return { url, publishableKey, internalKey };
}

export function requestIdFor(req: Request): string {
  const incoming = req.headers.get("x-request-id");
  if (incoming && /^[a-zA-Z0-9._-]{6,80}$/.test(incoming)) return incoming;
  return `req_${randomUUID().replace(/-/g, "").slice(0, 24)}`;
}

export interface ErrorResponseOptions {
  status?: number;
  details?: Record<string, unknown>;
  requestId?: string;
  headers?: Record<string, string>;
}

export function errorResponse(
  code: ApiErrorCode,
  message: string,
  options: ErrorResponseOptions = {}
): NextResponse {
  const requestId = options.requestId ?? `req_${randomUUID().replace(/-/g, "").slice(0, 24)}`;
  const status = options.status ?? API_ERROR_STATUS[code] ?? 500;
  const body: ApiErrorBody = {
    error: {
      code,
      message,
      ...(options.details ? { details: options.details } : {}),
      request_id: requestId,
    },
  };
  return NextResponse.json(body, {
    status,
    headers: {
      "x-request-id": requestId,
      ...(options.headers ?? {}),
    },
  });
}

export interface BackendRequestOptions {
  method?: string;
  body?: unknown;
  internal?: boolean;
  headers?: Record<string, string>;
  timeoutMs?: number;
}

/**
 * Server-to-server request to Medusa. Never exposes the internal key or
 * publishable key to the browser (they stay in server env).
 */
export async function backendRequest(
  path: string,
  options: BackendRequestOptions = {}
): Promise<Response> {
  const config = getBackendConfig();
  if (!config) {
    throw new Error("BACKEND_NOT_CONFIGURED");
  }

  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    "x-publishable-api-key": config.publishableKey,
    ...(options.headers ?? {}),
  };
  if (options.internal) {
    headers["x-klarone-internal-key"] = config.internalKey;
  }

  return fetch(`${config.url}${path}`, {
    method: options.method ?? "GET",
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    cache: "no-store",
    signal: AbortSignal.timeout(options.timeoutMs ?? 30000),
  });
}

/**
 * Proxies an internal Medusa store route (`API_SPEC.md` §5) and forwards the
 * standard error body, status, `Retry-After` and request id. Network failures
 * return a clean `SERVICE_UNAVAILABLE` error instead of crashing the route.
 */
export async function proxyInternal(
  req: NextRequest,
  path: string,
  options: Omit<BackendRequestOptions, "internal"> = {}
): Promise<NextResponse> {
  const config = getBackendConfig();
  if (!config) {
    return errorResponse(
      "SERVICE_UNAVAILABLE",
      "Checkout is not configured yet. Please try again later.",
      { requestId: requestIdFor(req) }
    );
  }

  const incomingRequestId = req.headers.get("x-request-id");
  const headers: Record<string, string> = {
    ...(options.headers ?? {}),
    ...(incomingRequestId ? { "x-request-id": incomingRequestId } : {}),
  };

  try {
    const res = await backendRequest(path, {
      ...options,
      internal: true,
      headers,
    });
    const text = await res.text();
    let data: unknown = {};
    if (text) {
      try {
        data = JSON.parse(text);
      } catch {
        data = null;
      }
    }

    if (data === null || typeof data !== "object" || Array.isArray(data)) {
      return errorResponse(
        res.ok ? "INTERNAL_ERROR" : "SERVICE_UNAVAILABLE",
        "Checkout service returned an unexpected response. Please try again.",
        {
          status: res.ok ? 502 : res.status,
          requestId: requestIdFor(req),
        }
      );
    }

    const responseHeaders: Record<string, string> = {};
    const retryAfter = res.headers.get("retry-after");
    if (retryAfter) responseHeaders["Retry-After"] = retryAfter;
    const responseRequestId = res.headers.get("x-request-id");
    if (responseRequestId) responseHeaders["x-request-id"] = responseRequestId;
    const cacheControl = res.headers.get("cache-control");
    if (cacheControl) responseHeaders["Cache-Control"] = cacheControl;
    const vary = res.headers.get("vary");
    if (vary) responseHeaders["Vary"] = vary;

    if (!res.ok && !("error" in (data as Record<string, unknown>))) {
      const upstreamMessage = (data as { message?: unknown }).message;
      return errorResponse(
        res.status >= 500 ? "SERVICE_UNAVAILABLE" : "INTERNAL_ERROR",
        typeof upstreamMessage === "string"
          ? upstreamMessage
          : "Checkout request failed. Please try again.",
        {
          status: res.status,
          requestId: requestIdFor(req),
          headers: responseHeaders,
        }
      );
    }

    return NextResponse.json(data, { status: res.status, headers: responseHeaders });
  } catch (error) {
    console.error(`[bff] internal request failed (${path})`, error);
    return errorResponse(
      "SERVICE_UNAVAILABLE",
      "Checkout service is temporarily unavailable. Please try again.",
      { requestId: requestIdFor(req) }
    );
  }
}

export async function readJsonObject(
  req: NextRequest
): Promise<Record<string, unknown> | null> {
  try {
    const data = await req.json();
    if (!data || typeof data !== "object" || Array.isArray(data)) return null;
    return data as Record<string, unknown>;
  } catch {
    return null;
  }
}

export function clientIp(req: NextRequest): string {
  const forwarded = req.headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first;
  }
  return req.headers.get("x-real-ip") ?? "anonymous";
}
