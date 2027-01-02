import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { adminActorOf, writeAuditLog } from "../../../../lib/access";
import { bodyOf, handleRouteError } from "../../../../lib/api";
import { createRefurbGrade, listRefurbGrades } from "../../../../lib/catalog-admin";

/** GET /admin/catalog/grades - list condition grade definitions. */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  try {
    const grades = await listRefurbGrades(req.scope);
    res.status(200).json({ grades, count: grades.length });
  } catch (error) {
    handleRouteError(req, res, error);
  }
}

/** POST /admin/catalog/grades - create (or restore) a grade definition. */
export async function POST(req: MedusaRequest, res: MedusaResponse) {
  try {
    const actor = adminActorOf(req)!;
    const grade = await createRefurbGrade(req.scope, bodyOf(req));
    await writeAuditLog(req.scope, req, {
      actor,
      action: "catalog.grade_created",
      resourceType: "refurb_grade",
      resourceId: grade.code,
      after: grade,
    });
    res.status(201).json({ grade });
  } catch (error) {
    handleRouteError(req, res, error);
  }
}

export const AUTHENTICATE = false;
