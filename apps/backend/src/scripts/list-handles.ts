import type { MedusaContainer, ExecArgs } from "@medusajs/framework/types";
import { getPg, rowsOf } from "../lib/pg";

export default async function listHandles({ container }: { container: MedusaContainer } | ExecArgs) {
  const pg = getPg(container);
  const result = rowsOf(
    await pg.raw(`select handle, title from "product" where deleted_at is null order by handle`)
  );
  for (const row of result) {
    console.log(`${row.handle} - ${row.title}`);
  }
  console.log(`\nTotal: ${result.length} products`);
}
