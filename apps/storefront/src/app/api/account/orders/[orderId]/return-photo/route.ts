import { NextRequest, NextResponse } from "next/server";
import { respondWithError } from "@/lib/server/errors";
import {
  errorResponse,
  readJsonObject,
  requestIdFor,
} from "@/lib/server/http";
import { enforceRateLimit } from "@/lib/server/rate-limit";
import { createReturnPhotoUpload } from "@/lib/server/account";
import { requireSessionToken } from "@/lib/server/session";

export const dynamic = "force-dynamic";

const ALLOWED_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);

interface OrderRouteContext {
  params: Promise<{ orderId: string }>;
}

/**
 * POST /api/account/orders/:orderId/return-photo
 * Returns `{ upload_url, object_key, expires_at }` for a presigned R2 PUT
 * (JPEG/PNG/WebP, max 5 per return request; OD-A06 provisional).
 */
export async function POST(req: NextRequest, context: OrderRouteContext) {
  const limited = await enforceRateLimit(req, "return_photo", 30);
  if (limited) return limited;
  try {
    const token = requireSessionToken(req);
    const { orderId } = await context.params;
    const body = await readJsonObject(req);
    const contentType =
      typeof body?.content_type === "string"
        ? body.content_type.trim().toLowerCase()
        : "";
    if (!ALLOWED_TYPES.has(contentType)) {
      return errorResponse(
        "VALIDATION_ERROR",
        "Photos must be JPEG, PNG, or WebP images.",
        {
          requestId: requestIdFor(req),
          details: { field: "content_type" },
        }
      );
    }
    const upload = await createReturnPhotoUpload(token, orderId.trim(), contentType);
    const response = NextResponse.json(upload);
    response.headers.set("Cache-Control", "no-store");
    return response;
  } catch (error) {
    return respondWithError(
      req,
      error,
      "We couldn't prepare that photo upload. Please try again."
    );
  }
}
