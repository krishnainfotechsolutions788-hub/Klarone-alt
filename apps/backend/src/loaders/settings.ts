import type { MedusaContainer } from "@medusajs/framework/types";
import { refreshPlatformSettings } from "../lib/settings";

/**
 * Hydrates persisted admin settings (`platform_setting`) into the in-process
 * cache at startup so synchronous config accessors (`getCheckoutConfig`,
 * `getInvoiceTaxConfig`) honour runtime overrides from the first request.
 */
export default async function settingsLoader({
  container,
}: {
  container: MedusaContainer;
}): Promise<void> {
  await refreshPlatformSettings(container);
}
