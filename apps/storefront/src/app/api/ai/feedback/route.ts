import { NextRequest, NextResponse } from "next/server";
import { aiFeedbackRequestSchema } from "@klarone/shared";
import { recordAiFeedbackRemote } from "@/lib/ai/backend";
import { enforceAiRateLimit } from "@/lib/ai/limits";
import { errorResponse, requestIdFor } from "@/lib/server/http";

export const dynamic = "force-dynamic";

/**
 * POST /api/ai/feedback
 * Proxies thumbs up/down feedback to `/store/ai/sessions/:id/feedback`.
 */
export async function POST(req: NextRequest) {
  const requestId = requestIdFor(req);
  const limited = await enforceAiRateLimit(req, "feedback", 60, "1 m");
  if (limited.limited) {
    return errorResponse(
      "AI_RATE_LIMITED",
      "Too many feedback requests. Please try again shortly.",
      {
        status: 429,
        requestId,
        headers: { "Retry-After": String(limited.retryAfterSeconds ?? 60) },
      }
    );
  }

  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    return errorResponse("VALIDATION_ERROR", "Request body must be valid JSON.", {
      status: 400,
      requestId,
    });
  }
  const parsed = aiFeedbackRequestSchema.safeParse(raw);
  if (!parsed.success) {
    return errorResponse("VALIDATION_ERROR", "Please check the feedback and try again.", {
      status: 400,
      requestId,
      details: { field: parsed.error.issues[0]?.path.join(".") || undefined },
    });
  }

  const { session_id: sessionId, ...payload } = parsed.data;
  try {
    const result = await recordAiFeedbackRemote(sessionId, payload);
    if (result.ok) {
      return NextResponse.json(result.data ?? { ok: true }, {
        status: 201,
        headers: { "x-request-id": requestId },
      });
    }
    if (result.status === 404) {
      return errorResponse("NOT_FOUND", "AI session not found.", {
        status: 404,
        requestId,
      });
    }
    if (result.status === 429) {
      return errorResponse(
        "AI_RATE_LIMITED",
        "Too many feedback requests. Please try again shortly.",
        {
          status: 429,
          requestId,
          headers: { "Retry-After": "60" },
        }
      );
    }
    return errorResponse(
      "SERVICE_UNAVAILABLE",
      "Could not save feedback right now. Please try again.",
      { status: 503, requestId }
    );
  } catch (error) {
    console.error("[api/ai/feedback] failed", error);
    return errorResponse(
      "SERVICE_UNAVAILABLE",
      "Could not save feedback right now. Please try again.",
      { requestId }
    );
  }
}
