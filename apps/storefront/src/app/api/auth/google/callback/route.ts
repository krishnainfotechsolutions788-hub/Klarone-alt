import { NextResponse, type NextRequest } from "next/server";
import {
  completeGoogleCallback,
  getAccountProfile,
  mergeGuestCart,
} from "@/lib/server/auth";
import { attachSessionCookie } from "@/lib/server/session";

export const dynamic = "force-dynamic";

/**
 * GET /api/auth/google/callback?code=&state=
 * Completes the Google OAuth exchange through Medusa, creates/links the
 * customer, refreshes the token so it carries the customer actor id, sets the
 * session cookie, merges the guest cart, and lands on the account page.
 */
export async function GET(req: NextRequest) {
  const loginUrl = new URL("/account/login", req.url);
  const params = req.nextUrl.searchParams;
  const code = params.get("code")?.trim() ?? "";
  const state = params.get("state")?.trim() ?? "";
  const oauthError = params.get("error");

  if (oauthError || !code || !state) {
    loginUrl.searchParams.set("error", "google_failed");
    return NextResponse.redirect(loginUrl);
  }

  try {
    const token = await completeGoogleCallback(code, state);
    await mergeGuestCart(req, token);
    try {
      await getAccountProfile(token);
    } catch (error) {
      console.warn("[auth] Google profile fetch after sign-in failed", error);
    }
    const response = NextResponse.redirect(new URL("/account", req.url));
    attachSessionCookie(response, token);
    return response;
  } catch (error) {
    console.warn("[auth] Google callback failed", error);
    loginUrl.searchParams.set("error", "google_failed");
    return NextResponse.redirect(loginUrl);
  }
}
