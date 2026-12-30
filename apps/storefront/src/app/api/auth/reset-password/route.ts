import { NextRequest, NextResponse } from "next/server";
import { validatePassword } from "@/lib/account-validation";
import { BffError, respondWithError } from "@/lib/server/errors";
import { readJsonObject, requestIdFor, errorResponse } from "@/lib/server/http";
import { enforceAuthRateLimit } from "@/lib/server/rate-limit";
import { resetPassword } from "@/lib/server/auth";

export const dynamic = "force-dynamic";

/**
 * POST /api/auth/reset-password
 * Completes a password reset with the single-use token from the email link.
 * Body `{ token, password }`; the token is validated by Medusa.
 */
export async function POST(req: NextRequest) {
  try {
    const limited = await enforceAuthRateLimit(req, "reset-password");
    if (limited) return limited;

    const body = await readJsonObject(req);
    const token = typeof body?.token === "string" ? body.token.trim() : "";
    const password = typeof body?.password === "string" ? body.password : "";

    const passwordError = validatePassword(password);
    if (!token || passwordError) {
      return errorResponse(
        "VALIDATION_ERROR",
        !token ? "The reset link is missing its token. Request a new link." : passwordError!,
        {
          requestId: requestIdFor(req),
          details: {
            fields: [(!token ? "token" : "password")],
            ...(token ? {} : { reason: "invalid_or_expired_token" }),
          },
        }
      );
    }

    try {
      await resetPassword(token, password);
    } catch (error) {
      if (error instanceof BffError) {
        return errorResponse(error.code, error.message, {
          status: error.status,
          requestId: requestIdFor(req),
          ...(error.details ? { details: error.details } : {}),
        });
      }
      throw error;
    }
    return NextResponse.json({ reset: true });
  } catch (error) {
    return respondWithError(
      req,
      error,
      "We couldn't reset your password right now. Please try again."
    );
  }
}
