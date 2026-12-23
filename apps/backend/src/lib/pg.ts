import type { MedusaContainer } from "@medusajs/framework/types";
import { ContainerRegistrationKeys } from "@medusajs/framework/utils";

type RawResult = { rows?: any[] } & any[];

/** Resolves the shared Knex connection Medusa uses for Postgres. */
export function getPg(container: MedusaContainer): any {
  return container.resolve(ContainerRegistrationKeys.PG_CONNECTION);
}

export function rowsOf<T = any>(result: unknown): T[] {
  if (Array.isArray(result)) return result as T[];
  if (result && typeof result === "object" && Array.isArray((result as RawResult).rows)) {
    return (result as RawResult).rows as T[];
  }
  return [];
}
