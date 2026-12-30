import { NextRequest, NextResponse } from "next/server";
import { respondWithError } from "@/lib/server/errors";
import { errorResponse, readJsonObject, requestIdFor } from "@/lib/server/http";
import { enforceAuthRateLimit } from "@/lib/server/rate-limit";
import { confirmEmailVerification } from "@/lib/server/auth";

export const dynamic = "force-dynamic";

/**
 * POST /api/auth/verify-email/confirm
 * Consumes the signed verification token and marks the customer's email
 * verified. Body `{ token }`; works with or without a session.
 */
export async function POST(req: NextRequest) {
  try {
    const limited = await enforceAuthRateLimit(req, "verify-email");
    if (limited) return limited;

    const body = await readJsonObject(req);
    const token = typeof body?.token === "string" ? body.token.trim() : "";
    if (!token) {
      return errorResponse("VALIDATION_ERROR", "The verification link is missing its token.", {
        requestId: requestIdFor(req),
        details: { field: "token" },
      });
    }
    const result = await confirmEmailVerification(token);
    return NextResponse.json({ verified: true, email: result.email });
  } catch (error) {
    return respondWithError(
      req,
      error,
      "We couldn't verify your email right now. Please try again."
    );
  }
}
