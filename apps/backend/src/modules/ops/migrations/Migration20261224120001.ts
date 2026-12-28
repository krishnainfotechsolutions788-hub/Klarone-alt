import { Migration } from "@medusajs/framework/mikro-orm/migrations";

/**
 * Shiprocket pincode cache table for serviceability + COD eligibility caching.
 */
export class Migration20261224120001 extends Migration {
  override async up(): Promise<void> {
    this.addSql(`
      create table if not exists "shiprocket_pincode_cache" (
        "pincode" text not null,
        "serviceable" boolean not null default true,
        "city" text null,
        "state" text null,
        "state_code" text null,
        "eta_min_days" integer null,
        "eta_max_days" integer null,
        "cod_available" boolean not null default false,
        "cod_fee_paise" integer not null default 0,
        "cod_cap_paise" integer not null default 0,
        "expires_at" timestamptz not null,
        constraint "shiprocket_pincode_cache_pkey" primary key ("pincode")
      );
    `);

    this.addSql(`
      create index if not exists "IDX_shiprocket_pincode_cache_expires" on "shiprocket_pincode_cache" ("expires_at");
    `);
  }

  override async down(): Promise<void> {
    this.addSql(`drop table if exists "shiprocket_pincode_cache" cascade;`);
  }
}