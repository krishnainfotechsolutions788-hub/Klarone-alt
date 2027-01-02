import { MedusaService } from "@medusajs/framework/utils";
import { AuditLog, RolePermission, StaffInvite, StaffProfile } from "./models";

/**
 * Access module (`DATABASE_SCHEMA.md` §5.4): staff profiles, role permission
 * seed, invitations and the append-only audit log.
 */
class AccessModuleService extends MedusaService({
  StaffProfile,
  RolePermission,
  StaffInvite,
  AuditLog,
}) {}

export default AccessModuleService;
