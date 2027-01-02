import { MedusaService } from "@medusajs/framework/utils";
import {
  ImportJob,
  ImportRowError,
  PlatformSetting,
  RequestIdempotency,
  WebhookEvent,
} from "./models";

/**
 * Platform module (`DATABASE_SCHEMA.md` §5.7). Phase 2 adds import jobs and row
 * errors (`import_job`, `import_row_error`); webhook events and document
 * sequences are added by Phases 4 and 6.
 */
class PlatformModuleService extends MedusaService({
  ImportJob,
  ImportRowError,
  WebhookEvent,
  PlatformSetting,
  RequestIdempotency,
}) {}

export default PlatformModuleService;
