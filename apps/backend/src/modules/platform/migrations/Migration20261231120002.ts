import { Migration } from "@medusajs/framework/mikro-orm/migrations";

/**
 * Phase 7: persistent admin settings + idempotency storage for admin
 * mutations (`platform` module).
 */
export class Migration20261231120002 extends Migration {
  override async up(): Promise<void> {
    this.addSql(`
      create table if not exists "platform_setting" (
        "key" text not null,
        "value" jsonb not null,
        "updated_by" text null,
        "created_at" timestamptz not null default now(),
        "updated_at" timestamptz not null default now(),
        constraint "platform_setting_pkey" primary key ("key")
      );
    `);

    this.addSql(`
      create table if not exists "request_idempotency" (
        "id" text not null,
        "scope" text not null,
        "key" text not null,
        "request_hash" text null,
        "response_status" integer null,
        "response_body" jsonb null,
        "created_at" timestamptz not null default now(),
        "updated_at" timestamptz not null default now(),
        constraint "request_idempotency_pkey" primary key ("id")
      );
    `);
    this.addSql(
      `create unique index if not exists "UQ_request_idempotency_scope_key" on "request_idempotency" ("scope", "key");`
    );
  }

  override async down(): Promise<void> {
    this.addSql(`drop table if exists "request_idempotency" cascade;`);
    this.addSql(`drop table if exists "platform_setting" cascade;`);
  }
}
