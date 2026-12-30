import { NextRequest, NextResponse } from "next/server";
import { respondWithError } from "@/lib/server/errors";
import { errorResponse, readJsonObject, requestIdFor } from "@/lib/server/http";
import { enforceRateLimit } from "@/lib/server/rate-limit";
import { deleteAddress, updateAddress } from "@/lib/server/account";
import { requireSessionToken } from "@/lib/server/session";

export const dynamic = "force-dynamic";

interface AddressRouteContext {
  params: Promise<{ addressId: string }>;
}

/** POST /api/account/addresses/:addressId — edit a saved address. */
export async function POST(req: NextRequest, context: AddressRouteContext) {
  try {
    const token = requireSessionToken(req);
    const limited = await enforceRateLimit(req, "account_address_write", 30);
    if (limited) return limited;

    const { addressId } = await context.params;
    const id = addressId?.trim();
    if (!id) {
      return errorResponse("VALIDATION_ERROR", "Address id is required.", {
        requestId: requestIdFor(req),
      });
    }
    const body = await readJsonObject(req);
    const addresses = await updateAddress(token, id, body);
    return NextResponse.json({ addresses });
  } catch (error) {
    return respondWithError(req, error, "We couldn't update that address. Please try again.");
  }
}

/** DELETE /api/account/addresses/:addressId — remove a saved address. */
export async function DELETE(req: NextRequest, context: AddressRouteContext) {
  try {
    const token = requireSessionToken(req);
    const limited = await enforceRateLimit(req, "account_address_write", 30);
    if (limited) return limited;

    const { addressId } = await context.params;
    const id = addressId?.trim();
    if (!id) {
      return errorResponse("VALIDATION_ERROR", "Address id is required.", {
        requestId: requestIdFor(req),
      });
    }
    const addresses = await deleteAddress(token, id);
    return NextResponse.json({ addresses });
  } catch (error) {
    return respondWithError(req, error, "We couldn't remove that address. Please try again.");
  }
}
