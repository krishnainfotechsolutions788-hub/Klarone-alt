import "server-only";
import { cookies } from "next/headers";
import type { NextRequest, NextResponse } from "next/server";
import { BffError } from "./errors";

/**
 * Customer session cookie (`API_SPEC.md` §3, §6). The Medusa customer JWT is
 * kept in an httpOnly, Secure (in production), SameSite=Lax cookie and is never
 * exposed to browser JavaScript.
 */
export const SESSION_COOKIE = "klarone_session";
// Medusa customer JWTs expire after 24h; mirror that on the cookie.
const SESSION_MAX_AGE = 60 * 60 * 24;

export function getSessionToken(req: NextRequest): string | null {
  const value = req.cookies.get(SESSION_COOKIE)?.value?.trim();
  return value ? value : null;
}

export function requireSessionToken(req: NextRequest): string {
  const token = getSessionToken(req);
  if (!token) {
    throw new BffError("UNAUTHORIZED", "Please sign in to continue.", { status: 401 });
  }
  return token;
}

/** Server Component / Server Action helper (reads the request cookie store). */
export async function getServerSessionToken(): Promise<string | null> {
  const store = await cookies();
  const value = store.get(SESSION_COOKIE)?.value?.trim();
  return value ? value : null;
}

export function attachSessionCookie(res: NextResponse, token: string): NextResponse {
  res.cookies.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: SESSION_MAX_AGE,
  });
  return res;
}

export function clearSessionCookie(res: NextResponse): NextResponse {
  res.cookies.set(SESSION_COOKIE, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 0,
  });
  return res;
}
