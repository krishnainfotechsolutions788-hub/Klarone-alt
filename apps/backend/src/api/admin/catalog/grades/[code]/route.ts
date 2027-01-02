import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { adminActorOf, writeAuditLog } from "../../../../../lib/access";
import { CheckoutError, bodyOf, handleRouteError } from "../../../../../lib/api";
import {
  deleteRefurbGrade,
  getRefurbGrade,
  updateRefurbGrade,
} from "../../../../../lib/catalog-admin";

/** GET /admin/catalog/grades/:code - grade detail. */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  try {
    const grade = await getRefurbGrade(req.scope, String(req.params.code));
    if (!grade) throw new CheckoutError("NOT_FOUND", "Grade not found.");
    res.status(200).json({ grade });
  } catch (error) {
    handleRouteError(req, res, error);
  }
}

/** PATCH /admin/catalog/grades/:code - edit grade definition. */
export async function PATCH(req: MedusaRequest, res: MedusaResponse) {
  try {
    const actor = adminActorOf(req)!;
    const result = await updateRefurbGrade(
      req.scope,
      String(req.params.code),
      bodyOf(req)
    );
    await writeAuditLog(req.scope, req, {
      actor,
      action: "catalog.grade_updated",
      resourceType: "refurb_grade",
      resourceId: result.after.code,
      before: result.before,
      after: result.after,
    });
    res.status(200).json({ grade: result.after });
  } catch (error) {
    handleRouteError(req, res, error);
  }
}

/** DELETE /admin/catalog/grades/:code - soft-delete an unused grade. */
export async function DELETE(req: MedusaRequest, res: MedusaResponse) {
  try {
    const actor = adminActorOf(req)!;
    const result = await deleteRefurbGrade(req.scope, String(req.params.code));
    await writeAuditLog(req.scope, req, {
      actor,
      action: "catalog.grade_deleted",
      resourceType: "refurb_grade",
      resourceId: result.code,
      before: result.before,
      after: { deleted: true },
    });
    res.status(200).json({ code: result.code, deleted: true });
  } catch (error) {
    handleRouteError(req, res, error);
  }
}

export const AUTHENTICATE = false;
