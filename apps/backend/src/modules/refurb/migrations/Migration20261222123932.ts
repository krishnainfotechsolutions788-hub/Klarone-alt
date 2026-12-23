import { Migration } from "@medusajs/framework/mikro-orm/migrations";

export class Migration20261222123932 extends Migration {

  override async up(): Promise<void> {
    this.addSql(`create table if not exists "refurb_grade" ("code" text not null, "label" text not null, "description" text not null, "battery_health_min_pct" integer not null default 0, "warranty_months_default" integer not null default 0, "display_order" integer not null default 0, "is_active" boolean not null default true, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "refurb_grade_pkey" primary key ("code"));`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_refurb_grade_deleted_at" ON "refurb_grade" ("deleted_at") WHERE deleted_at IS NULL;`);

    this.addSql(`create table if not exists "refurb_product_profile" ("product_id" text not null, "brand" text not null, "model" text not null, "specs_raw" jsonb null, "cpu_brand" text not null, "cpu_family" text not null, "cpu_model" text not null, "ram_gb" integer not null, "ram_type" text not null, "storage_gb" integer not null, "storage_type" text not null, "gpu_type" text not null, "gpu_model" text not null, "vram_gb" integer null, "screen_size_in" real not null, "resolution" text not null, "refresh_rate_hz" integer null, "weight_kg" real not null, "os" text not null, "ports" jsonb null, "use_case_tags" text[] not null, "search_summary" text not null, "accessories_included" text[] not null, "testing_checklist" jsonb null, "hsn_code" text not null default '8471', "default_warranty_months" integer not null default 6, "enrichment_status" text not null default 'pending', "enrichment_version" integer not null default 0, "enrichment_error" text null, "manual_overrides" jsonb null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "refurb_product_profile_pkey" primary key ("product_id"));`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_refurb_product_profile_deleted_at" ON "refurb_product_profile" ("deleted_at") WHERE deleted_at IS NULL;`);

    this.addSql(`create table if not exists "refurb_variant_profile" ("variant_id" text not null, "condition_grade_code" text not null, "battery_health_pct" integer not null, "cosmetic_notes" text null, "warranty_months" integer not null, "serial_or_asset_ref" text null, "accessories_included" jsonb null, "is_active" boolean not null default true, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "refurb_variant_profile_pkey" primary key ("variant_id"));`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_refurb_variant_profile_deleted_at" ON "refurb_variant_profile" ("deleted_at") WHERE deleted_at IS NULL;`);
  }

  override async down(): Promise<void> {
    this.addSql(`drop table if exists "refurb_grade" cascade;`);

    this.addSql(`drop table if exists "refurb_product_profile" cascade;`);

    this.addSql(`drop table if exists "refurb_variant_profile" cascade;`);
  }

}
