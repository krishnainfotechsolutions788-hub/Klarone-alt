import type { MedusaContainer, ExecArgs } from "@medusajs/framework/types";
import { getPg, rowsOf } from "../lib/pg";

export default async function checkEmbeddings({ container }: { container: MedusaContainer } | ExecArgs) {
  const pg = getPg(container);
  const result = rowsOf(
    await pg.raw(`select count(*) as total, count(embedding) as with_embedding from "search_document" where deleted_at is null`)
  );
  console.log("Search document stats:", result[0]);
  
  // Check a few documents
  const docs = rowsOf(
    await pg.raw(`select product_id, title, embedding is not null as has_embedding, embedding_model from "search_document" where deleted_at is null limit 5`)
  );
  console.log("Sample docs:", docs);
}
