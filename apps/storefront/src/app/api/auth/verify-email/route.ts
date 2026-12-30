import { NextRequest, NextResponse } from "next/server";
import { BffError, respondWithError } from "@/lib/server/errors";
import { errorResponse, requestIdFor } from "@/lib/server/http";
import { enforceAuthRateLimit } from "@/lib/server/rate-limit";
import { requestVerificationEmail } from "@/lib/server/auth";
import { getSessionToken } from "@/lib/server/session";

export const dynamic = "force-dynamic";

/**
 * POST /api/auth/verify-email
 * Sends (or resends) the 24-hour signed verification link to the signed-in
 * customer. Requires the session cookie.
 */
export async function POST(req: NextRequest) {
  try {
    const token = getSessionToken(req);
    if (!token) {
      throw new BffError("UNAUTHORIZED", "Please sign in to continue.", { status: 401 });
    }
    const limited = await enforceAuthRateLimit(req, "verify-email");
    if (limited) return limited;
    const result = await requestVerificationEmail(token);
    const response = NextResponse.json(result);
    response.headers.set("Cache-Control", "no-store");
    return response;
  } catch (error) {
    if (error instanceof BffError) {
      return errorResponse(error.code, error.message, {
        status: error.status,
        requestId: requestIdFor(req),
      });
    }
    return respondWithError(
      req,
      error,
      "We couldn't send a verification email right now. Please try again."
    );
  }
}
