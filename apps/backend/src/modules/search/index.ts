import { Module } from "@medusajs/framework/utils"
import SearchModuleService from "./service"

// "search" is reserved by Medusa's built-in Search Module (Modules.SEARCH),
// so the custom Klarone search module uses its own container key.
export const SEARCH_MODULE = "search_custom"

export default Module(SEARCH_MODULE, {
  service: SearchModuleService,
})
