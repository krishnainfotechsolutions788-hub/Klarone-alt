import { MedusaService } from "@medusajs/framework/utils";
import {
  RefurbGrade,
  RefurbProductProfile,
  RefurbVariantProfile,
} from "./models";

/**
 * Refurb catalog module (`DATABASE_SCHEMA.md` §5.1).
 * Adds the three custom tables and MedusaService CRUD helpers
 * (`listRefurbGrades`, `createRefurbProductProfiles`,
 * `updateRefurbVariantProfiles`, ...).
 */
class RefurbModuleService extends MedusaService({
  RefurbGrade,
  RefurbProductProfile,
  RefurbVariantProfile,
}) {}

export default RefurbModuleService;
