import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Small HS256 JWT helpers for guest lookup tokens, email-verification links
 * and verifying Medusa-issued customer tokens without extra dependencies.
 * Medusa's own JWT secret (`JWT_SECRET`) signs customer tokens.
 */
export interface JwtPayload {
  [key: string]: unknown;
  iat?: number;
  exp?: number;
}

function base64UrlEncode(input: Buffer | string): string {
  return Buffer.from(input)
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

function base64UrlDecode(input: string): Buffer | null {
  try {
    const padded = input.replace(/-/g, "+").replace(/_/g, "/");
    const pad = padded.length % 4 === 0 ? "" : "=".repeat(4 - (padded.length % 4));
    return Buffer.from(padded + pad, "base64");
  } catch {
    return null;
  }
}

export function signHs256Jwt(
  payload: Record<string, unknown>,
  secret: string,
  expiresInSeconds: number,
  now = Date.now()
): string {
  const iat = Math.floor(now / 1000);
  const body: JwtPayload = { ...payload, iat, exp: iat + expiresInSeconds };
  const header = base64UrlEncode(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const claims = base64UrlEncode(JSON.stringify(body));
  const signature = base64UrlEncode(
    createHmac("sha256", secret).update(`${header}.${claims}`).digest()
  );
  return `${header}.${claims}.${signature}`;
}

export function verifyHs256Jwt<T extends JwtPayload = JwtPayload>(
  token: string,
  secret: string,
  now = Date.now()
): T | null {
  if (!token || !secret) return null;
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  const [headerPart, claimsPart, signaturePart] = parts;
  try {
    const header = JSON.parse(base64UrlDecode(headerPart)?.toString("utf8") ?? "{}") as {
      alg?: string;
    };
    if (header.alg !== "HS256") return null;
    const expected = createHmac("sha256", secret)
      .update(`${headerPart}.${claimsPart}`)
      .digest();
    const provided = base64UrlDecode(signaturePart);
    if (!provided || provided.length !== expected.length) return null;
    if (!timingSafeEqual(provided, expected)) return null;
    const claims = JSON.parse(base64UrlDecode(claimsPart)?.toString("utf8") ?? "null") as
      | T
      | null;
    if (!claims || typeof claims !== "object") return null;
    const exp = Number(claims.exp ?? 0);
    if (exp > 0 && exp * 1000 <= now) return null;
    return claims;
  } catch {
    return null;
  }
}

function medusaJwtSecret(): string {
  return process.env.JWT_SECRET || "supersecret";
}

function lookupSecret(): string {
  return process.env.LOOKUP_TOKEN_SECRET || medusaJwtSecret();
}

function emailVerifySecret(): string {
  return process.env.EMAIL_VERIFY_SECRET || medusaJwtSecret();
}

// ---------------------------------------------------------------------------
// Guest order lookup token (`API_SPEC.md` §5.3)
// ---------------------------------------------------------------------------
const LOOKUP_TTL_SECONDS = 30 * 60;

export interface LookupTokenPayload extends JwtPayload {
  purpose: "guest_lookup";
  order_id: string;
}

export function signGuestLookupToken(orderId: string, now = Date.now()): string {
  return signHs256Jwt(
    { purpose: "guest_lookup", order_id: orderId },
    lookupSecret(),
    LOOKUP_TTL_SECONDS,
    now
  );
}

export function verifyGuestLookupToken(token: string, now = Date.now()): LookupTokenPayload | null {
  const claims = verifyHs256Jwt<LookupTokenPayload>(token, lookupSecret(), now);
  if (!claims || claims.purpose !== "guest_lookup" || typeof claims.order_id !== "string") {
    return null;
  }
  return claims;
}

// ---------------------------------------------------------------------------
// Medusa customer access token verification
// ---------------------------------------------------------------------------
export interface CustomerTokenClaims extends JwtPayload {
  actor_id?: string;
  actor_type?: string;
  auth_identity_id?: string;
}

export function verifyCustomerToken(token: string, now = Date.now()): CustomerTokenClaims | null {
  const claims = verifyHs256Jwt<CustomerTokenClaims>(token, medusaJwtSecret(), now);
  if (!claims) return null;
  if (claims.actor_type !== "customer") return null;
  if (typeof claims.actor_id !== "string" || !claims.actor_id) return null;
  return claims;
}

/**
 * Verifies a Medusa customer JWT that may not have an actor attached yet
 * (e.g. the registration token or the first Google callback token). Used only
 * to complete account association; never grants access to customer resources.
 */
export function verifyAuthIdentityToken(
  token: string,
  now = Date.now()
): (CustomerTokenClaims & { auth_identity_id: string }) | null {
  const claims = verifyHs256Jwt<CustomerTokenClaims>(token, medusaJwtSecret(), now);
  if (!claims) return null;
  if (claims.actor_type !== "customer") return null;
  if (typeof claims.auth_identity_id !== "string" || !claims.auth_identity_id) return null;
  return claims as CustomerTokenClaims & { auth_identity_id: string };
}

// ---------------------------------------------------------------------------
// Email verification token
// ---------------------------------------------------------------------------
const EMAIL_VERIFY_TTL_SECONDS = 24 * 60 * 60;

export interface EmailVerifyPayload extends JwtPayload {
  purpose: "email_verify";
  customer_id: string;
  email: string;
}

export function signEmailVerifyToken(
  customerId: string,
  email: string,
  now = Date.now()
): string {
  return signHs256Jwt(
    { purpose: "email_verify", customer_id: customerId, email: email.trim().toLowerCase() },
    emailVerifySecret(),
    EMAIL_VERIFY_TTL_SECONDS,
    now
  );
}

export function verifyEmailVerifyToken(
  token: string,
  now = Date.now()
): EmailVerifyPayload | null {
  const claims = verifyHs256Jwt<EmailVerifyPayload>(token, emailVerifySecret(), now);
  if (!claims || claims.purpose !== "email_verify") return null;
  if (typeof claims.customer_id !== "string" || typeof claims.email !== "string") return null;
  return claims;
}

export function readBearerToken(req: {
  headers?: Record<string, string | string[] | undefined>;
}): string | null {
  const header = req.headers?.authorization;
  const raw = Array.isArray(header) ? header[0] : header;
  if (!raw || typeof raw !== "string") return null;
  const match = raw.match(/^Bearer\s+(.+)$/i);
  return match?.[1]?.trim() || null;
}
