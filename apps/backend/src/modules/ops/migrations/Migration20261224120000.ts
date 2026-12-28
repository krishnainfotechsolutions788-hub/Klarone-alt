import { Migration } from "@medusajs/framework/mikro-orm/migrations";

/**
 * Ops module schema (`DATABASE_SCHEMA.md` §5.5):
 * - order_tax_details: billing details for GST invoicing
 * - order_operations: COD and exception operations
 * - cod_remittance: Shiprocket COD remittance batches
 * - cod_remittance_order: join table matching remittance to orders
 * - document_sequence: gap-free sequential numbering per financial year
 * - invoice: GST invoices
 * - credit_note: credit notes linked to refunds/invoices
 */
export class Migration20261224120000 extends Migration {
  override async up(): Promise<void> {
    this.addSql(`
      create table if not exists "order_tax_details" (
        "order_id" text not null,
        "buyer_gstin" text null,
        "legal_business_name" text null,
        "place_of_supply_state_code" text not null,
        "is_business_order" boolean not null default false,
        "invoice_email" text null,
        "created_at" timestamptz not null default now(),
        constraint "order_tax_details_pkey" primary key ("order_id")
      );
    `);

    this.addSql(`
      create table if not exists "order_operations" (
        "order_id" text not null,
        "payment_method" text not null default 'prepaid',
        "cod_status" text not null default 'not_applicable',
        "cod_fee_paise" integer not null default 0,
        "cod_amount_due_paise" integer not null default 0,
        "confirmation_due_at" timestamptz null,
        "confirmed_by" text null,
        "confirmed_at" timestamptz null,
        "rto_reason" text null,
        "rto_initiated_at" timestamptz null,
        "notes" text null,
        "updated_at" timestamptz not null default now(),
        constraint "order_operations_pkey" primary key ("order_id")
      );
    `);

    this.addSql(`
      create index if not exists "IDX_order_operations_cod_status" on "order_operations" ("cod_status");
    `);

    this.addSql(`
      create table if not exists "cod_remittance" (
        "id" text not null,
        "shiprocket_remittance_id" text not null,
        "amount_paise" integer not null,
        "remitted_at" timestamptz not null,
        "reference" text not null,
        "status" text not null default 'received',
        "reconciled_by" text null,
        "reconciled_at" timestamptz null,
        "created_at" timestamptz not null default now(),
        constraint "cod_remittance_pkey" primary key ("id")
      );
    `);

    this.addSql(`
      create unique index if not exists "UQ_cod_remittance_shiprocket_id" on "cod_remittance" ("shiprocket_remittance_id");
    `);

    this.addSql(`
      create table if not exists "cod_remittance_order" (
        "remittance_id" text not null,
        "order_id" text not null,
        "amount_paise" integer not null,
        constraint "cod_remittance_order_pkey" primary key ("remittance_id", "order_id")
      );
    `);

    this.addSql(`
      create index if not exists "IDX_cod_remittance_order_order_id" on "cod_remittance_order" ("order_id");
    `);

    this.addSql(`
      create table if not exists "document_sequence" (
        "doc_type" text not null,
        "financial_year" text not null,
        "prefix" text not null,
        "next_number" integer not null default 1,
        "updated_at" timestamptz not null default now(),
        constraint "document_sequence_pkey" primary key ("doc_type", "financial_year")
      );
    `);

    this.addSql(`
      create table if not exists "invoice" (
        "id" text not null,
        "invoice_number" text not null,
        "order_id" text not null,
        "invoice_date" date not null,
        "place_of_supply_state_code" text not null,
        "seller_legal_name" text not null,
        "seller_gstin" text not null,
        "seller_address" text not null,
        "buyer_name" text not null,
        "buyer_address" text not null,
        "buyer_gstin" text null,
        "line_items" jsonb not null,
        "taxable_value_paise" integer not null,
        "cgst_paise" integer not null,
        "sgst_paise" integer not null,
        "igst_paise" integer not null,
        "total_paise" integer not null,
        "tax_rate_pct" numeric(5,2) not null,
        "pdf_object_key" text not null,
        "status" text not null default 'issued',
        "issued_at" timestamptz not null,
        "created_at" timestamptz not null default now(),
        constraint "invoice_pkey" primary key ("id")
      );
    `);

    this.addSql(`
      create unique index if not exists "UQ_invoice_invoice_number" on "invoice" ("invoice_number");
    `);

    this.addSql(`
      create unique index if not exists "UQ_invoice_order_id" on "invoice" ("order_id");
    `);

    this.addSql(`
      create table if not exists "credit_note" (
        "id" text not null,
        "credit_note_number" text not null,
        "invoice_id" text not null,
        "order_id" text not null,
        "refund_id" text not null,
        "reason" text not null,
        "line_items" jsonb not null,
        "taxable_value_paise" integer not null,
        "cgst_paise" integer not null,
        "sgst_paise" integer not null,
        "igst_paise" integer not null,
        "total_paise" integer not null,
        "tax_rate_pct" numeric(5,2) not null,
        "pdf_object_key" text not null,
        "status" text not null default 'issued',
        "issued_at" timestamptz not null,
        "created_at" timestamptz not null default now(),
        constraint "credit_note_pkey" primary key ("id")
      );
    `);

    this.addSql(`
      create unique index if not exists "UQ_credit_note_credit_note_number" on "credit_note" ("credit_note_number");
    `);

    this.addSql(`
      create index if not exists "IDX_credit_note_invoice_id" on "credit_note" ("invoice_id");
    `);

    this.addSql(`
      create index if not exists "IDX_credit_note_order_id" on "credit_note" ("order_id");
    `);
  }

  override async down(): Promise<void> {
    this.addSql(`drop table if exists "credit_note" cascade;`);
    this.addSql(`drop table if exists "invoice" cascade;`);
    this.addSql(`drop table if exists "document_sequence" cascade;`);
    this.addSql(`drop table if exists "cod_remittance_order" cascade;`);
    this.addSql(`drop table if exists "cod_remittance" cascade;`);
    this.addSql(`drop table if exists "order_operations" cascade;`);
    this.addSql(`drop table if exists "order_tax_details" cascade;`);
  }
}