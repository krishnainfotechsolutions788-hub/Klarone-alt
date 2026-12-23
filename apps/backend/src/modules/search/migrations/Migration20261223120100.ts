import { Migration } from "@medusajs/framework/mikro-orm/migrations";

/**
 * Adds the text fingerprint used to avoid re-embedding unchanged product text
 * on lightweight updates (price/stock/grade/battery/warranty changes).
 */
export class Migration20261223120100 extends Migration {
  override async up(): Promise<void> {
    this.addSql(
      `alter table "search_document" add column if not exists "text_fingerprint" text null;`
    );
  }

  override async down(): Promise<void> {
    this.addSql(`alter table "search_document" drop column if exists "text_fingerprint";`);
  }
}
