import { NextRequest, NextResponse } from "next/server";
import { isValidEmail } from "@klarone/shared";
import { respondWithError } from "@/lib/server/errors";
import { readJsonObject, requestIdFor, errorResponse } from "@/lib/server/http";
import { enforceAuthRateLimit } from "@/lib/server/rate-limit";
import {
  getAccountProfile,
  loginCustomer,
  mergeGuestCart,
} from "@/lib/server/auth";
import { attachSessionCookie } from "@/lib/server/session";

export const dynamic = "force-dynamic";

/**
 * POST /api/auth/login
 * Signs a customer in via Medusa, sets the httpOnly session cookie, and merges
 * the current guest cart into the customer's cart (best effort).
 */
export async function POST(req: NextRequest) {
  try {
    const body = await readJsonObject(req);
    const email =
      typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";
    const password = typeof body?.password === "string" ? body.password : "";

    if (!isValidEmail(email) || !password) {
      return errorResponse("VALIDATION_ERROR", "Enter your email and password.", {
        requestId: requestIdFor(req),
        details: { fields: [!isValidEmail(email) ? "email" : "password"] },
      });
    }

    const limited = await enforceAuthRateLimit(req, "login", { email });
    if (limited) return limited;

    const token = await loginCustomer(email, password);
    await mergeGuestCart(req, token);
    const customer = await getAccountProfile(token);

    const response = NextResponse.json({ customer });
    attachSessionCookie(response, token);
    return response;
  } catch (error) {
    return respondWithError(req, error, "We couldn't sign you in right now. Please try again.");
  }
}
