import { NextRequest } from "next/server";
import { aiChatRequestSchema } from "@klarone/shared";
import { enforceAiRateLimit } from "@/lib/ai/limits";
import { AiChatError, createAiChatStream } from "@/lib/ai/orchestrator";
import { errorResponse, requestIdFor } from "@/lib/server/http";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * POST /api/ai/chat (`API_SPEC.md` §6, `AI_SPEC.md` §4)
 * Rate-limited streamed AI recommendation turn. Validation, rate-limit, config
 * and session errors return a standard JSON error before the stream starts;
 * turn output uses `data: <AiStreamEvent JSON>\n\n` server-sent events.
 */
export async function POST(req: NextRequest) {
  const requestId = requestIdFor(req);

  const minuteLimit = await enforceAiRateLimit(req, "chat_min", 10, "1 m");
  if (minuteLimit.limited) {
    return errorResponse(
      "AI_RATE_LIMITED",
      "Too many messages. Please wait a minute and try again.",
      {
        status: 429,
        requestId,
        headers: { "Retry-After": String(minuteLimit.retryAfterSeconds ?? 60) },
      }
    );
  }
  const dayLimit = await enforceAiRateLimit(req, "chat_day", 60, "1 d");
  if (dayLimit.limited) {
    return errorResponse(
      "AI_RATE_LIMITED",
      "You've reached today's chat limit. Please come back tomorrow.",
      {
        status: 429,
        requestId,
        headers: { "Retry-After": String(Math.max(1, dayLimit.retryAfterSeconds ?? 3600)) },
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

  const parsed = aiChatRequestSchema.safeParse(raw);
  if (!parsed.success) {
    const first = parsed.error.issues[0];
    const message =
      first?.path[0] === "message" && first.code === "too_big"
        ? "Message must be 1,000 characters or fewer."
        : first?.path[0] === "message"
          ? "Message cannot be empty."
          : "Please check your request and try again.";
    return errorResponse("VALIDATION_ERROR", message, {
      status: 400,
      requestId,
      details: {
        field: first?.path.join(".") || undefined,
      },
    });
  }

  try {
    const streamResponse = await createAiChatStream({
      body: parsed.data,
      requestId,
    });
    const headers = new Headers(streamResponse.headers);
    headers.set("x-request-id", requestId);
    return new Response(streamResponse.body, { status: 200, headers });
  } catch (error) {
    if (error instanceof AiChatError) {
      return errorResponse(error.code, error.message, {
        status: error.status,
        requestId,
        details: error.details,
        headers: error.headers,
      });
    }
    console.error("[api/ai/chat] failed", error);
    return errorResponse(
      "SERVICE_UNAVAILABLE",
      "AI recommendations are temporarily unavailable. Please try again.",
      { requestId }
    );
  }
}
