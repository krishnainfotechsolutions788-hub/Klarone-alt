import { NextRequest, NextResponse } from "next/server";
import { isValidEmail } from "@klarone/shared";
import { validatePassword } from "@/lib/account-validation";
import { respondWithError } from "@/lib/server/errors";
import { readJsonObject, requestIdFor, errorResponse } from "@/lib/server/http";
import { enforceAuthRateLimit } from "@/lib/server/rate-limit";
import {
  getAccountProfile,
  mergeGuestCart,
  registerCustomer,
} from "@/lib/server/auth";
import { attachSessionCookie } from "@/lib/server/session";

export const dynamic = "force-dynamic";

/**
 * POST /api/auth/register
 * Creates the Medusa auth identity + customer, signs the customer in, merges
 * the guest cart, and requests the verification email.
 */
export async function POST(req: NextRequest) {
  try {
    const body = await readJsonObject(req);
    const email =
      typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";
    const password = typeof body?.password === "string" ? body.password : "";
    const firstName =
      typeof body?.first_name === "string" ? body.first_name.trim() : "";
    const lastName = typeof body?.last_name === "string" ? body.last_name.trim() : "";

    const fields: string[] = [];
    if (!isValidEmail(email)) fields.push("email");
    if (validatePassword(password)) fields.push("password");
    if (!firstName) fields.push("first_name");
    if (!lastName) fields.push("last_name");
    if (fields.length > 0) {
      const message =
        fields.includes("email")
          ? "Enter a valid email address."
          : fields.includes("password")
            ? validatePassword(password) ?? "Choose a valid password."
            : "Enter your first and last name.";
      return errorResponse("VALIDATION_ERROR", message, {
        requestId: requestIdFor(req),
        details: { fields },
      });
    }

    const limited = await enforceAuthRateLimit(req, "register", { email });
    if (limited) return limited;

    const token = await registerCustomer({
      email,
      password,
      first_name: firstName,
      last_name: lastName,
    });
    await mergeGuestCart(req, token);
    const customer = await getAccountProfile(token);

    const response = NextResponse.json({ customer });
    attachSessionCookie(response, token);
    return response;
  } catch (error) {
    return respondWithError(
      req,
      error,
      "We couldn't create your account right now. Please try again."
    );
  }
}
