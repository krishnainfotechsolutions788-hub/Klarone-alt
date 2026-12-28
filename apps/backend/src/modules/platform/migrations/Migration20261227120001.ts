import { Migration } from "@medusajs/framework/mikro-orm/migrations";

/**
 * Inbound webhook idempotency + audit table (`DATABASE_SCHEMA.md` §5.6).
 */
export class Migration20261227120001 extends Migration {
  override async up(): Promise<void> {
    this.addSql(`
      create table if not exists "webhook_event" (
        "id" text not null,
        "provider" text not null,
        "event_id" text not null,
        "event_type" text null,
        "payload" jsonb null,
        "signature_valid" boolean not null default false,
        "status" text not null default 'received',
        "error" text null,
        "processed_at" timestamptz null,
        "created_at" timestamptz not null default now(),
        "updated_at" timestamptz not null default now(),
        "deleted_at" timestamptz null,
        constraint "webhook_event_pkey" primary key ("id")
      );
    `);

    this.addSql(`
      create unique index if not exists "UQ_webhook_event_provider_event_id"
        on "webhook_event" ("provider", "event_id");
    `);
    this.addSql(`
      create index if not exists "IDX_webhook_event_status"
        on "webhook_event" ("status");
    `);
  }

  override async down(): Promise<void> {
    this.addSql(`drop table if exists "webhook_event" cascade;`);
  }
}
