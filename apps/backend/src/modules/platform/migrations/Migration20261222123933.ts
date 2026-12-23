import { Migration } from "@medusajs/framework/mikro-orm/migrations";

export class Migration20261222123933 extends Migration {

  override async up(): Promise<void> {
    this.addSql(`create table if not exists "import_job" ("id" text not null, "file_object_key" text null, "status" text not null default 'uploaded', "total_rows" integer not null default 0, "valid_rows" integer not null default 0, "error_rows" integer not null default 0, "report" jsonb null, "created_by" text null, "finished_at" timestamptz null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "import_job_pkey" primary key ("id"));`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_import_job_deleted_at" ON "import_job" ("deleted_at") WHERE deleted_at IS NULL;`);

    this.addSql(`create table if not exists "import_row_error" ("id" text not null, "import_job_id" text not null, "row_number" integer not null, "sku" text null, "field" text null, "message" text not null, "raw_row" jsonb null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "import_row_error_pkey" primary key ("id"));`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_import_row_error_deleted_at" ON "import_row_error" ("deleted_at") WHERE deleted_at IS NULL;`);
  }

  override async down(): Promise<void> {
    this.addSql(`drop table if exists "import_job" cascade;`);

    this.addSql(`drop table if exists "import_row_error" cascade;`);
  }

}
