import { NextResponse } from "next/server";
import { clearSessionCookie } from "@/lib/server/session";

export const dynamic = "force-dynamic";

/**
 * POST /api/auth/logout
 * Clears the httpOnly session cookie. Medusa customer JWTs are stateless, so
 * the client discards the token (204).
 */
export async function POST() {
  const response = new NextResponse(null, { status: 204 });
  clearSessionCookie(response);
  return response;
}
