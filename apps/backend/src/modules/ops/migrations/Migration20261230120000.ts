import { Migration } from "@medusajs/framework/mikro-orm/migrations";

/**
 * Phase 6: customer post-purchase requests (`return_request`).
 *
 * `request_type` is `return` (after delivery) or `cancel` (before dispatch).
 * Only one open request per `(order_id, request_type)` is allowed at a time via
 * a partial unique index; decided/closed requests keep their history.
 */
export class Migration20261230120000 extends Migration {
  override async up(): Promise<void> {
    this.addSql(`
      create table if not exists "return_request" (
        "id" text not null,
        "order_id" text not null,
        "customer_id" text null,
        "request_type" text not null default 'return',
        "reason_code" text not null,
        "notes" text null,
        "photo_object_keys" jsonb not null default '[]'::jsonb,
        "status" text not null default 'requested',
        "decided_by" text null,
        "decided_at" timestamptz null,
        "medusa_return_id" text null,
        "created_at" timestamptz not null default now(),
        "updated_at" timestamptz not null default now(),
        constraint "return_request_pkey" primary key ("id")
      );
    `);

    this.addSql(`
      create index if not exists "IDX_return_request_order_id" on "return_request" ("order_id");
    `);
    this.addSql(`
      create index if not exists "IDX_return_request_status" on "return_request" ("status");
    `);
    this.addSql(`
      create index if not exists "IDX_return_request_customer_id" on "return_request" ("customer_id");
    `);
    this.addSql(`
      create unique index if not exists "UQ_return_request_open"
        on "return_request" ("order_id", "request_type")
        where "status" in ('requested', 'approved', 'received');
    `);
  }

  override async down(): Promise<void> {
    this.addSql(`drop table if exists "return_request" cascade;`);
  }
}
