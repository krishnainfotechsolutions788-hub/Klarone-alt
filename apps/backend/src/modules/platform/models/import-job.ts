import { model } from "@medusajs/framework/utils";

/**
 * CSV import runs (FR-042, `DATABASE_SCHEMA.md` §5.7).
 * Phase 2 writes jobs from the import script; the admin UI + upload route land
 * in Phase 7.
 */
export const ImportJob = model.define("import_job", {
  id: model.id({ prefix: "impjob" }).primaryKey(),
  file_object_key: model.text().nullable(),
  status: model.text().default("uploaded"),
  total_rows: model.number().default(0),
  valid_rows: model.number().default(0),
  error_rows: model.number().default(0),
  report: model.json().nullable(),
  created_by: model.text().nullable(),
  finished_at: model.dateTime().nullable(),
});

export default ImportJob;
