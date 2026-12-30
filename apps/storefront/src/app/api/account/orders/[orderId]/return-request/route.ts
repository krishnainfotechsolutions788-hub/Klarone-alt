import { NextRequest } from "next/server";
import { RETURN_REQUEST_REASON_VALUES } from "@klarone/shared";
import { respondWithError } from "@/lib/server/errors";
import {
  errorResponse,
  proxyInternal,
  readJsonObject,
  requestIdFor,
} from "@/lib/server/http";
import { enforceRateLimit } from "@/lib/server/rate-limit";
import { authHeaders } from "@/lib/server/auth";
import { requireSessionToken } from "@/lib/server/session";

export const dynamic = "force-dynamic";

interface OrderRouteContext {
  params: Promise<{ orderId: string }>;
}

/**
 * POST /api/account/orders/:orderId/return-request
 * Customer-authenticated return request. Body `{ reason_code, notes?,
 * photo_object_keys? }` -> `201 { request_id, status: "requested" }`.
 */
export async function POST(req: NextRequest, context: OrderRouteContext) {
  const limited = await enforceRateLimit(req, "order_return_request", 20);
  if (limited) return limited;
  try {
    const token = requireSessionToken(req);
    const { orderId } = await context.params;
    const body = await readJsonObject(req);
    const reasonCode =
      typeof body?.reason_code === "string" ? body.reason_code.trim() : "";
    if (
      !RETURN_REQUEST_REASON_VALUES.includes(
        reasonCode as (typeof RETURN_REQUEST_REASON_VALUES)[number]
      )
    ) {
      return errorResponse("VALIDATION_ERROR", "Please choose a valid return reason.", {
        requestId: requestIdFor(req),
        details: { field: "reason_code" },
      });
    }
    const notes =
      typeof body?.notes === "string" && body.notes.trim()
        ? body.notes.trim().slice(0, 2000)
        : undefined;
    const photoKeys = Array.isArray(body?.photo_object_keys)
      ? (body!.photo_object_keys as unknown[]).filter(
          (key): key is string => typeof key === "string" && key.length > 0
        )
      : undefined;
    return proxyInternal(
      req,
      `/store/orders/${encodeURIComponent(orderId.trim())}/return-request`,
      {
        method: "POST",
        headers: authHeaders(token),
        body: {
          reason_code: reasonCode,
          ...(notes ? { notes } : {}),
          ...(photoKeys ? { photo_object_keys: photoKeys } : {}),
        },
      }
    );
  } catch (error) {
    return respondWithError(
      req,
      error,
      "We couldn't submit your return request. Please try again."
    );
  }
}
