import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { adminActorOf, writeAuditLog } from "../../../../lib/access";
import { CheckoutError, bodyOf, handleRouteError, stringField } from "../../../../lib/api";
import { runIdempotent } from "../../../../lib/idempotency";
import {
  getCodRemittanceById,
  listCodRemittances,
  recordCodRemittance,
} from "../../../../lib/remittances";

/** GET /admin/cod/remittances?status=&limit=&offset= - list remittance batches. */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  try {
    const query = req.query as Record<string, unknown>;
    const result = await listCodRemittances(req.scope, {
      status: typeof query.status === "string" && query.status ? query.status : undefined,
      limit: query.limit !== undefined ? Number(query.limit) : undefined,
      offset: query.offset !== undefined ? Number(query.offset) : undefined,
    });
    res.status(200).json(result);
  } catch (error) {
    handleRouteError(req, res, error);
  }
}

/** POST /admin/cod/remittances - record a remittance batch manually. */
export async function POST(req: MedusaRequest, res: MedusaResponse) {
  try {
    await runIdempotent(req, res, req.scope, "cod_remittance_record", async () => {
      const actor = adminActorOf(req)!;
      const body = bodyOf(req);
      const shiprocketRemittanceId =
        stringField(body, "shiprocket_remittance_id") ?? stringField(body, "remittance_id") ?? "";
      const amountRaw = body.amount_paise;
      if (amountRaw === undefined || amountRaw === null) {
        throw new CheckoutError("VALIDATION_ERROR", "amount_paise is required.", {
          field: "amount_paise",
        });
      }
      const recorded = await recordCodRemittance(req.scope, {
        shiprocketRemittanceId,
        amountPaise: Number(amountRaw),
        remittedAt: typeof body.remitted_at === "string" ? body.remitted_at : null,
        reference: stringField(body, "reference") ?? null,
      });
      const remittance = await getCodRemittanceById(req.scope, recorded.remittance.id);
      await writeAuditLog(req.scope, req, {
        actor,
        action: "cod.remittance_recorded",
        resourceType: "cod_remittance",
        resourceId: recorded.remittance.id,
        after: {
          shiprocket_remittance_id: recorded.remittance.shiprocket_remittance_id,
          amount_paise: Number(recorded.remittance.amount_paise),
          reference: recorded.remittance.reference,
        },
      });
      return {
        status: recorded.created ? 201 : 200,
        body: { remittance, created: recorded.created },
      };
    });
  } catch (error) {
    handleRouteError(req, res, error);
  }
}

export const AUTHENTICATE = false;
