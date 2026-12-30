import { NextRequest, NextResponse } from "next/server";
import { respondWithError } from "@/lib/server/errors";
import { readJsonObject } from "@/lib/server/http";
import { enforceRateLimit } from "@/lib/server/rate-limit";
import { createAddress, listAddresses } from "@/lib/server/account";
import { requireSessionToken } from "@/lib/server/session";

export const dynamic = "force-dynamic";

/** GET /api/account/addresses — saved addresses for the signed-in customer. */
export async function GET(req: NextRequest) {
  try {
    const token = requireSessionToken(req);
    const addresses = await listAddresses(token);
    const response = NextResponse.json({ addresses });
    response.headers.set("Cache-Control", "no-store");
    return response;
  } catch (error) {
    return respondWithError(req, error, "We couldn't load your addresses. Please try again.");
  }
}

/** POST /api/account/addresses — add a saved address. */
export async function POST(req: NextRequest) {
  try {
    const token = requireSessionToken(req);
    const limited = await enforceRateLimit(req, "account_address_write", 30);
    if (limited) return limited;

    const body = await readJsonObject(req);
    const addresses = await createAddress(token, body);
    return NextResponse.json({ addresses });
  } catch (error) {
    return respondWithError(req, error, "We couldn't save that address. Please try again.");
  }
}
