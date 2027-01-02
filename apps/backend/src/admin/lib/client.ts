/**
 * Small fetch wrapper for Klarone admin extension pages.
 *
 * Medusa sets `window.__sdk` in the admin dashboard and configures it from
 * `admin.backendUrl` (with the active session/JWT auth mode). Reusing that
 * config keeps admin extensions working both same-origin (dev, session cookie)
 * and cross-origin (staging/prod, Bearer token) without hardcoding URLs.
 */
export class AdminApiError extends Error {
  status?: number;
  code?: string;
  details?: unknown;

  constructor(message: string, status?: number, code?: string, details?: unknown) {
    super(message);
    this.name = "AdminApiError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export interface AdminRequestOptions {
  method?: string;
  body?: unknown;
  query?: Record<string, string | number | boolean | undefined | null>;
  headers?: Record<string, string>;
}

interface AdminSdkClient {
  config?: {
    baseUrl?: string;
    auth?: { type?: string };
  };
  getToken?: () => Promise<string | null | undefined>;
}

function adminSdkClient(): AdminSdkClient | null {
  const w = window as unknown as { __sdk?: { client?: AdminSdkClient } };
  return w.__sdk?.client ?? null;
}

function resolveBaseUrl(client: AdminSdkClient | null): string {
  const configured = client?.config?.baseUrl || "/";
  return new URL(configured, window.location.origin).toString().replace(/\/+$/, "");
}

export async function adminFetch<T>(
  path: string,
  options: AdminRequestOptions = {}
): Promise<T> {
  const client = adminSdkClient();
  const baseUrl = resolveBaseUrl(client);
  const url = new URL(`${baseUrl}${path.startsWith("/") ? path : `/${path}`}`);

  if (options.query) {
    for (const [key, value] of Object.entries(options.query)) {
      if (value === undefined || value === null || value === "") continue;
      url.searchParams.set(key, String(value));
    }
  }

  const authType = client?.config?.auth?.type ?? "session";
  const headers: Record<string, string> = {
    accept: "application/json",
    ...(options.headers ?? {}),
  };
  if (options.body !== undefined) {
    headers["content-type"] = "application/json";
  }
  if (authType !== "session" && client?.getToken) {
    const token = await client.getToken();
    if (token) headers.authorization = `Bearer ${token}`;
  }

  let response: Response;
  try {
    response = await fetch(url.toString(), {
      method: options.method ?? "GET",
      headers,
      credentials: authType === "session" ? "include" : "omit",
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
    });
  } catch (error) {
    throw new AdminApiError(
      error instanceof Error ? error.message : "Network request failed."
    );
  }

  const text = await response.text();
  let payload: unknown = null;
  if (text) {
    try {
      payload = JSON.parse(text);
    } catch {
      payload = text;
    }
  }

  if (!response.ok) {
    const body = payload as {
      error?: { code?: string; message?: string; details?: unknown };
    } | null;
    const message =
      body?.error?.message ||
      (typeof payload === "string" && payload.trim() ? payload.slice(0, 200) : "") ||
      (response.status === 401
        ? "Please sign in again."
        : response.status === 403
          ? "You do not have permission to perform this action."
          : `Request failed (${response.status}).`);
    throw new AdminApiError(message, response.status, body?.error?.code, body?.error?.details);
  }

  return payload as T;
}

export function adminErrorMessage(error: unknown): string {
  if (error instanceof AdminApiError) return error.message;
  if (error instanceof Error) return error.message;
  return "Something went wrong.";
}
