import { NextResponse, type NextRequest } from "next/server";
import { startGoogleAuth } from "@/lib/server/auth";

export const dynamic = "force-dynamic";

/**
 * GET /api/auth/google
 * Starts the Medusa Google OAuth flow and redirects the browser to Google.
 * When Google is not configured on the backend, redirects back to sign-in
 * with a friendly message.
 */
export async function GET(req: NextRequest) {
  const loginUrl = new URL("/account/login", req.url);
  try {
    const location = await startGoogleAuth();
    return NextResponse.redirect(location);
  } catch (error) {
    console.warn("[auth] Google sign-in unavailable", error);
    loginUrl.searchParams.set("error", "google_unavailable");
    return NextResponse.redirect(loginUrl);
  }
}
