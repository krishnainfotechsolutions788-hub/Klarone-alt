import { NextRequest, NextResponse } from "next/server";
import { isValidPhone, normalizePhone } from "@klarone/shared";
import { respondWithError } from "@/lib/server/errors";
import { errorResponse, readJsonObject, requestIdFor } from "@/lib/server/http";
import { enforceRateLimit } from "@/lib/server/rate-limit";
import { getAccountProfile, updateAccountProfile } from "@/lib/server/auth";
import { requireSessionToken } from "@/lib/server/session";

export const dynamic = "force-dynamic";

/** GET /api/account/me — signed-in customer profile (includes email_verified). */
export async function GET(req: NextRequest) {
  try {
    const token = requireSessionToken(req);
    const customer = await getAccountProfile(token);
    const response = NextResponse.json({ customer });
    response.headers.set("Cache-Control", "no-store");
    return response;
  } catch (error) {
    return respondWithError(req, error, "We couldn't load your account. Please try again.");
  }
}

/** POST /api/account/me — update first/last name and phone. */
export async function POST(req: NextRequest) {
  try {
    const token = requireSessionToken(req);
    const limited = await enforceRateLimit(req, "account_update", 30);
    if (limited) return limited;

    const body = await readJsonObject(req);
    if (!body) {
      return errorResponse("VALIDATION_ERROR", "Profile details are required.", {
        requestId: requestIdFor(req),
      });
    }
    const input: { first_name?: string; last_name?: string; phone?: string | null } = {};
    if (typeof body.first_name === "string") {
      const firstName = body.first_name.trim();
      if (!firstName) {
        return errorResponse("VALIDATION_ERROR", "Enter your first name.", {
          requestId: requestIdFor(req),
          details: { field: "first_name" },
        });
      }
      input.first_name = firstName;
    }
    if (typeof body.last_name === "string") input.last_name = body.last_name.trim();
    if (body.phone !== undefined) {
      if (body.phone === null || body.phone === "") {
        input.phone = null;
      } else if (typeof body.phone === "string") {
        if (!isValidPhone(body.phone)) {
          return errorResponse("VALIDATION_ERROR", "Enter a valid 10-digit Indian mobile number.", {
            requestId: requestIdFor(req),
            details: { field: "phone" },
          });
        }
        input.phone = normalizePhone(body.phone);
      } else {
        return errorResponse("VALIDATION_ERROR", "Enter a valid phone number.", {
          requestId: requestIdFor(req),
          details: { field: "phone" },
        });
      }
    }
    const customer = await updateAccountProfile(token, input);
    return NextResponse.json({ customer });
  } catch (error) {
    return respondWithError(req, error, "We couldn't update your profile. Please try again.");
  }
}
