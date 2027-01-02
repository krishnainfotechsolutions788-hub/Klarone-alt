import { Migration } from "@medusajs/framework/mikro-orm/migrations";

/**
 * Phase 7: refund execution details + Shiprocket shipment events
 * (`DATABASE_SCHEMA.md` §5.5).
 */
export class Migration20261231120001 extends Migration {
  override async up(): Promise<void> {
    this.addSql(`
      create table if not exists "refund_detail" (
        "id" text not null,
        "order_id" text not null,
        "medusa_refund_id" text null,
        "amount_paise" integer not null,
        "method" text not null,
        "razorpay_refund_id" text null,
        "payout_reference" text null,
        "status" text not null default 'requested',
        "reason" text not null default '',
        "requested_by" text null,
        "processed_by" text null,
        "processed_at" timestamptz null,
        "failure_reason" text null,
        "idempotency_key" text null,
        "created_at" timestamptz not null default now(),
        "updated_at" timestamptz not null default now(),
        constraint "refund_detail_pkey" primary key ("id")
      );
    `);
    this.addSql(`create index if not exists "IDX_refund_detail_order_id" on "refund_detail" ("order_id");`);
    this.addSql(`create index if not exists "IDX_refund_detail_status" on "refund_detail" ("status");`);
    this.addSql(
      `create unique index if not exists "UQ_refund_detail_idempotency" on "refund_detail" ("idempotency_key") where "idempotency_key" is not null;`
    );

    this.addSql(`
      create table if not exists "shipment_event" (
        "id" text not null,
        "order_id" text not null,
        "fulfillment_id" text null,
        "shiprocket_shipment_id" text null,
        "awb" text null,
        "courier" text null,
        "status" text not null,
        "event_at" timestamptz not null,
        "payload" jsonb null,
        "created_at" timestamptz not null default now(),
        constraint "shipment_event_pkey" primary key ("id")
      );
    `);
    this.addSql(
      `create index if not exists "IDX_shipment_event_order_event" on "shipment_event" ("order_id", "event_at" desc);`
    );
  }

  override async down(): Promise<void> {
    this.addSql(`drop table if exists "shipment_event" cascade;`);
    this.addSql(`drop table if exists "refund_detail" cascade;`);
  }
}
