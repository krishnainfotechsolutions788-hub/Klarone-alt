import "server-only";
import type { NextRequest } from "next/server";
import type { AccountProfile } from "@klarone/shared";
import { backendRequest } from "./http";
import { getCartId } from "./cart";
import { BffError, backendErrorFrom, readJsonSafe } from "./errors";

export function authHeaders(token: string): Record<string, string> {
  return { Authorization: `Bearer ${token}` };
}

function safeOrigin(): string {
  return (
    process.env.KLARONE_STOREFRONT_URL ||
    process.env.NEXT_PUBLIC_SITE_URL ||
    "http://localhost:3000"
  ).replace(/\/+$/, "");
}

function tokenFrom(data: unknown): string | null {
  if (!data || typeof data !== "object") return null;
  const token = (data as { token?: unknown }).token;
  return typeof token === "string" && token ? token : null;
}

// ---------------------------------------------------------------------------
// Email + password
// ---------------------------------------------------------------------------
export async function loginCustomer(email: string, password: string): Promise<string> {
  const res = await backendRequest("/auth/customer/emailpass", {
    method: "POST",
    body: { email, password },
  });
  const data = await readJsonSafe(res);
  if (!res.ok) {
    if (res.status === 401 || res.status === 400) {
      throw new BffError("UNAUTHORIZED", "Incorrect email or password. Please try again.", {
        status: 401,
      });
    }
    throw backendErrorFrom(res, data, "We couldn't sign you in right now. Please try again.");
  }
  const token = tokenFrom(data);
  if (!token) {
    throw new BffError("SERVICE_UNAVAILABLE", "We couldn't sign you in right now. Please try again.");
  }
  return token;
}

export async function registerCustomer(input: {
  email: string;
  password: string;
  first_name: string;
  last_name: string;
}): Promise<string> {
  const email = input.email.trim().toLowerCase();
  const register = await backendRequest("/auth/customer/emailpass/register", {
    method: "POST",
    body: { email, password: input.password },
  });
  const registerData = await readJsonSafe(register);
  if (!register.ok) {
    const upstream =
      registerData && typeof registerData === "object" && typeof (registerData as { message?: unknown }).message === "string"
        ? String((registerData as { message?: unknown }).message)
        : "";
    if (/already exists/i.test(upstream)) {
      throw new BffError(
        "CONFLICT",
        "An account with this email already exists. Sign in instead, or reset your password.",
        { status: 409 }
      );
    }
    if (register.status === 400 || register.status === 401 || register.status === 422) {
      throw new BffError(
        "VALIDATION_ERROR",
        "We couldn't create your account with those details. Check your email and password.",
        { status: 400 }
      );
    }
    throw backendErrorFrom(
      register,
      registerData,
      "We couldn't create your account right now. Please try again."
    );
  }
  const actorlessToken = tokenFrom(registerData);
  if (!actorlessToken) {
    throw new BffError("SERVICE_UNAVAILABLE", "We couldn't create your account right now. Please try again.");
  }

  const createCustomer = await backendRequest("/store/customers", {
    method: "POST",
    headers: authHeaders(actorlessToken),
    body: {
      email,
      first_name: input.first_name.trim(),
      last_name: input.last_name.trim(),
    },
  });
  await readJsonSafe(createCustomer);
  if (!createCustomer.ok) {
    throw new BffError(
      "SERVICE_UNAVAILABLE",
      "We couldn't finish setting up your account. Try signing in, or reset your password if you already registered.",
      { status: 502 }
    );
  }

  // Sign in again so the session token carries the customer actor id.
  const token = await loginCustomer(email, input.password);

  // Fire the verification email (best effort; account is usable either way).
  try {
    await requestVerificationEmail(token);
  } catch (error) {
    console.warn("[auth] verification email request failed", error);
  }
  return token;
}

/**
 * Attaches the current guest cart (cookie) to the signed-in customer.
 * Best-effort: a missing/failed merge never blocks sign-in.
 */
export async function mergeGuestCart(req: NextRequest, token: string): Promise<void> {
  const cartId = getCartId(req);
  if (!cartId) return;
  try {
    // Medusa's StoreUpdateCartCustomer schema is a strict empty object, so do
    // not send `additional_data` here (it would 400 and silently skip the merge).
    const res = await backendRequest(`/store/carts/${encodeURIComponent(cartId)}/customer`, {
      method: "POST",
      headers: authHeaders(token),
      body: {},
    });
    if (!res.ok && res.status !== 404) {
      console.warn(`[auth] guest cart merge failed (${res.status})`);
    }
  } catch (error) {
    console.warn("[auth] guest cart merge failed", error);
  }
}

// ---------------------------------------------------------------------------
// Google OAuth (via Medusa auth-google when configured)
// ---------------------------------------------------------------------------
export interface AuthProviderInfo {
  id: string;
  display_name?: string;
}

export async function getAuthProviders(): Promise<AuthProviderInfo[]> {
  try {
    const res = await backendRequest("/auth/customer/providers");
    if (!res.ok) return [];
    const data = (await res.json()) as { providers?: unknown };
    if (!Array.isArray(data?.providers)) return [];
    const providers: AuthProviderInfo[] = [];
    for (const entry of data.providers) {
      if (!entry || typeof entry !== "object") continue;
      const record = entry as { id?: unknown; display_name?: unknown };
      if (typeof record.id !== "string") continue;
      providers.push({
        id: record.id,
        ...(typeof record.display_name === "string"
          ? { display_name: record.display_name }
          : {}),
      });
    }
    return providers;
  } catch (error) {
    console.warn("[auth] provider discovery failed", error);
    return [];
  }
}

export async function isGoogleAuthEnabled(): Promise<boolean> {
  const providers = await getAuthProviders();
  return providers.some((provider) => provider.id === "google");
}

export async function startGoogleAuth(): Promise<string> {
  const res = await backendRequest("/auth/customer/google", {
    method: "POST",
    body: { callback_url: `${safeOrigin()}/api/auth/google/callback` },
  });
  const data = await readJsonSafe(res);
  if (!res.ok) {
    throw new BffError(
      "SERVICE_UNAVAILABLE",
      "Google sign-in isn't available right now. Please use email and password.",
      { status: 503 }
    );
  }
  const location =
    data && typeof data === "object" && typeof (data as { location?: unknown }).location === "string"
      ? String((data as { location?: unknown }).location)
      : null;
  if (!location) {
    throw new BffError(
      "SERVICE_UNAVAILABLE",
      "Google sign-in isn't available right now. Please use email and password.",
      { status: 503 }
    );
  }
  return location;
}

/**
 * Exchanges Google's `code`/`state` through Medusa, associates the auth
 * identity with a customer (creating one on first sign-in), refreshes the token
 * so it carries `actor_id`, and returns the customer session token.
 */
export async function completeGoogleCallback(code: string, state: string): Promise<string> {
  const callbackRes = await backendRequest(
    `/auth/customer/google/callback?code=${encodeURIComponent(code)}&state=${encodeURIComponent(state)}`,
    { method: "GET" }
  );
  const callbackData = await readJsonSafe(callbackRes);
  if (!callbackRes.ok) {
    throw new BffError(
      "UNAUTHORIZED",
      "Google sign-in couldn't be completed. Please try again.",
      { status: 401 }
    );
  }
  const initialToken = tokenFrom(callbackData);
  if (!initialToken) {
    throw new BffError(
      "UNAUTHORIZED",
      "Google sign-in couldn't be completed. Please try again.",
      { status: 401 }
    );
  }

  const complete = await backendRequest("/store/auth/google/complete", {
    method: "POST",
    internal: true,
    headers: authHeaders(initialToken),
    body: {},
  });
  const completeData = await readJsonSafe(complete);
  if (!complete.ok) {
    throw backendErrorFrom(
      complete,
      completeData,
      "We couldn't finish Google sign-in. Please try again."
    );
  }

  const refresh = await backendRequest("/auth/token/refresh", {
    method: "POST",
    headers: authHeaders(initialToken),
    body: {},
  });
  const refreshData = await readJsonSafe(refresh);
  const refreshedToken = refresh.ok ? tokenFrom(refreshData) : null;
  if (!refreshedToken) {
    throw new BffError(
      "SERVICE_UNAVAILABLE",
      "We couldn't finish Google sign-in. Please try again.",
      { status: 503 }
    );
  }
  return refreshedToken;
}

// ---------------------------------------------------------------------------
// Password reset + email verification
// ---------------------------------------------------------------------------
/** Always resolves `{ accepted: true }`; callers must not reveal account existence. */
export async function requestPasswordReset(email: string): Promise<void> {
  try {
    await backendRequest("/auth/customer/emailpass/reset-password", {
      method: "POST",
      body: { identifier: email, metadata: {} },
    });
  } catch (error) {
    console.warn("[auth] password reset request failed", error);
  }
}

export async function resetPassword(token: string, password: string): Promise<void> {
  const res = await backendRequest("/auth/customer/emailpass/update", {
    method: "POST",
    headers: authHeaders(token),
    body: { password },
  });
  if (!res.ok) {
    throw new BffError(
      "VALIDATION_ERROR",
      "This reset link is invalid or has expired. Please request a new one.",
      { status: 422, details: { reason: "invalid_or_expired_token" } }
    );
  }
}

export async function requestVerificationEmail(
  token: string
): Promise<{ already_verified: boolean; sent: boolean }> {
  const res = await backendRequest("/store/auth/verify-email/request", {
    method: "POST",
    internal: true,
    headers: authHeaders(token),
    body: {},
  });
  const data = await readJsonSafe(res);
  if (!res.ok) {
    throw backendErrorFrom(
      res,
      data,
      "We couldn't send a verification email right now. Please try again."
    );
  }
  const record = (data ?? {}) as { already_verified?: unknown; sent?: unknown };
  return {
    already_verified: Boolean(record.already_verified),
    sent: Boolean(record.sent),
  };
}

export async function confirmEmailVerification(
  token: string
): Promise<{ customer_id: string; email: string; verified: true }> {
  const res = await backendRequest("/store/auth/verify-email/confirm", {
    method: "POST",
    internal: true,
    body: { token },
  });
  const data = await readJsonSafe(res);
  if (!res.ok) {
    throw backendErrorFrom(
      res,
      data,
      "This verification link is invalid or has expired. Please request a new one."
    );
  }
  const record = (data ?? {}) as { customer_id?: unknown; email?: unknown };
  return {
    customer_id: String(record.customer_id ?? ""),
    email: String(record.email ?? ""),
    verified: true,
  };
}

// ---------------------------------------------------------------------------
// Profile
// ---------------------------------------------------------------------------
export async function getAccountProfile(token: string): Promise<AccountProfile> {
  const res = await backendRequest("/store/account/me", {
    method: "GET",
    internal: true,
    headers: authHeaders(token),
  });
  const data = await readJsonSafe(res);
  if (!res.ok) {
    throw backendErrorFrom(res, data, "We couldn't load your account. Please try again.", {
      401: "Your session has expired. Please sign in again.",
    });
  }
  const customer = (data as { customer?: AccountProfile } | null)?.customer;
  if (!customer) {
    throw new BffError("SERVICE_UNAVAILABLE", "We couldn't load your account. Please try again.");
  }
  return customer;
}

export async function updateAccountProfile(
  token: string,
  input: { first_name?: string; last_name?: string; phone?: string | null }
): Promise<AccountProfile> {
  const body: Record<string, unknown> = {};
  if (typeof input.first_name === "string") body.first_name = input.first_name.trim();
  if (typeof input.last_name === "string") body.last_name = input.last_name.trim();
  if (input.phone !== undefined) {
    body.phone = input.phone ? input.phone.trim() : null;
  }
  const res = await backendRequest("/store/customers/me", {
    method: "POST",
    headers: authHeaders(token),
    body,
  });
  const data = await readJsonSafe(res);
  if (!res.ok) {
    throw backendErrorFrom(res, data, "We couldn't update your profile. Please try again.", {
      401: "Your session has expired. Please sign in again.",
    });
  }
  return getAccountProfile(token);
}
