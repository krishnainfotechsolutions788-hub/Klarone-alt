import type { ApiErrorBody } from "@klarone/shared";

export class ApiClientError extends Error {
  readonly code: string;
  readonly status: number;
  readonly details?: Record<string, unknown>;
  readonly requestId?: string;

  constructor(
    message: string,
    options: {
      code?: string;
      status?: number;
      details?: Record<string, unknown>;
      requestId?: string;
    } = {}
  ) {
    super(message);
    this.name = "ApiClientError";
    this.code = options.code ?? "INTERNAL_ERROR";
    this.status = options.status ?? 0;
    this.details = options.details;
    this.requestId = options.requestId;
  }
}

/**
 * Small JSON fetch wrapper for the storefront BFF. Converts standard
 * `{ error: { code, message, details, request_id } }` responses into typed
 * `ApiClientError`s so UI components can render a clear message and branch on
 * `code`/`details.reason`.
 */
export async function apiRequest<T>(
  url: string,
  init: RequestInit = {}
): Promise<T> {
  let response: Response;
  try {
    response = await fetch(url, {
      ...init,
      credentials: "same-origin",
      headers: {
        "Content-Type": "application/json",
        ...(init.headers ?? {}),
      },
    });
  } catch {
    throw new ApiClientError(
      "We couldn't reach Klarone. Check your connection and try again.",
      { code: "NETWORK_ERROR" }
    );
  }

  const text = await response.text();
  let data: unknown = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = null;
    }
  }

  if (!response.ok) {
    const body = data as Partial<ApiErrorBody> | null;
    const error = body?.error;
    throw new ApiClientError(
      error?.message ?? "Something went wrong. Please try again.",
      {
        code: error?.code ?? "INTERNAL_ERROR",
        status: response.status,
        details: error?.details,
        requestId: error?.request_id,
      }
    );
  }

  return data as T;
}
