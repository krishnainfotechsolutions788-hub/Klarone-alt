import { NextRequest, NextResponse } from "next/server";
import { aiOutcomeRequestSchema } from "@klarone/shared";
import { recordAiOutcomeRemote } from "@/lib/ai/backend";
import { enforceAiRateLimit } from "@/lib/ai/limits";
import { errorResponse, requestIdFor } from "@/lib/server/http";

export const dynamic = "force-dynamic";

/**
 * POST /api/ai/outcome
 * Outcome attribution (`card_impression`, `pdp_click`, `add_to_cart`,
 * `purchase`). Accepts `sendBeacon` bodies sent as `text/plain` or JSON and
 * always acknowledges telemetry with `202 { accepted: true }` when valid.
 */
export async function POST(req: NextRequest) {
  const requestId = requestIdFor(req);
  const limited = await enforceAiRateLimit(req, "outcome", 60, "1 m");
  if (limited.limited) {
    return errorResponse(
      "AI_RATE_LIMITED",
      "Too many events. Please try again shortly.",
      {
        status: 429,
        requestId,
        headers: { "Retry-After": String(limited.retryAfterSeconds ?? 60) },
      }
    );
  }

  let raw: unknown = null;
  try {
    const text = await req.text();
    if (text) raw = JSON.parse(text);
  } catch {
    raw = null;
  }
  const parsed = aiOutcomeRequestSchema.safeParse(raw);
  if (!parsed.success) {
    return errorResponse("VALIDATION_ERROR", "Invalid outcome event.", {
      status: 400,
      requestId,
      details: { field: parsed.error.issues[0]?.path.join(".") || undefined },
    });
  }

  try {
    const result = await recordAiOutcomeRemote(parsed.data);
    if (!result.ok && result.status >= 400 && result.status < 500) {
      return errorResponse("UNPROCESSABLE", "Outcome event was rejected.", {
        status: 422,
        requestId,
      });
    }
  } catch (error) {
    // Outcome telemetry must never block the shopper.
    console.warn("[api/ai/outcome] upstream failed", error);
  }
  return NextResponse.json({ accepted: true }, {
    status: 202,
    headers: { "x-request-id": requestId },
  });
}
