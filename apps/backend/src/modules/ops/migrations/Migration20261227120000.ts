import { Migration } from "@medusajs/framework/mikro-orm/migrations";

/**
 * Phase 4 checkout support tables:
 * - checkout_session: idempotent checkout attempts (prepaid + COD)
 * - notification_log: idempotent transactional email log
 */
export class Migration20261227120000 extends Migration {
  override async up(): Promise<void> {
    this.addSql(`
      create table if not exists "checkout_session" (
        "id" text not null,
        "idempotency_key" text not null,
        "cart_id" text not null,
        "payment_method" text not null,
        "status" text not null default 'pending_payment',
        "email" text not null,
        "phone" text not null,
        "shipping_address" jsonb not null,
        "billing_address" jsonb null,
        "buyer_gstin" text null,
        "legal_business_name" text null,
        "state_code" text null,
        "amount_paise" integer not null default 0,
        "cod_fee_paise" integer not null default 0,
        "razorpay_order_id" text null,
        "razorpay_payment_id" text null,
        "order_id" text null,
        "failure_reason" text null,
        "expires_at" timestamptz null,
        "completed_at" timestamptz null,
        "created_at" timestamptz not null default now(),
        "updated_at" timestamptz not null default now(),
        "deleted_at" timestamptz null,
        constraint "checkout_session_pkey" primary key ("id")
      );
    `);

    this.addSql(`
      create unique index if not exists "UQ_checkout_session_idempotency_key"
        on "checkout_session" ("idempotency_key");
    `);
    this.addSql(`
      create index if not exists "IDX_checkout_session_cart_id"
        on "checkout_session" ("cart_id");
    `);
    this.addSql(`
      create index if not exists "IDX_checkout_session_razorpay_order_id"
        on "checkout_session" ("razorpay_order_id");
    `);
    this.addSql(`
      create index if not exists "IDX_checkout_session_status_expires"
        on "checkout_session" ("status", "expires_at");
    `);

    this.addSql(`
      create table if not exists "notification_log" (
        "id" text not null,
        "order_id" text not null,
        "template" text not null,
        "recipient" text not null,
        "status" text not null default 'pending',
        "provider_id" text null,
        "error" text null,
        "sent_at" timestamptz null,
        "created_at" timestamptz not null default now(),
        "updated_at" timestamptz not null default now(),
        "deleted_at" timestamptz null,
        constraint "notification_log_pkey" primary key ("id")
      );
    `);

    this.addSql(`
      create unique index if not exists "UQ_notification_log_order_template"
        on "notification_log" ("order_id", "template");
    `);
  }

  override async down(): Promise<void> {
    this.addSql(`drop table if exists "notification_log" cascade;`);
    this.addSql(`drop table if exists "checkout_session" cascade;`);
  }
}
