import { NextRequest, NextResponse } from "next/server";
import { isValidEmail } from "@klarone/shared";
import { readJsonObject } from "@/lib/server/http";
import { enforceAuthRateLimit } from "@/lib/server/rate-limit";
import { requestPasswordReset } from "@/lib/server/auth";

export const dynamic = "force-dynamic";

/**
 * POST /api/auth/forgot-password
 * Always responds `202 { accepted: true }` to avoid account enumeration.
 * Medusa's reset-password route emits `auth.password_reset`; our subscriber
 * emails the 15-minute single-use link.
 */
export async function POST(req: NextRequest) {
  const body = await readJsonObject(req);
  const email =
    typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";

  const limited = await enforceAuthRateLimit(req, "forgot-password", {
    email: isValidEmail(email) ? email : null,
  });
  if (limited) return limited;

  if (isValidEmail(email)) {
    await requestPasswordReset(email);
  }
  return NextResponse.json({ accepted: true }, { status: 202 });
}
