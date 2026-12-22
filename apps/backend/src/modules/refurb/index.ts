import { Module } from "@medusajs/framework/utils"
import RefurbModuleService from "./service"

export const REFURB_MODULE = "refurb"

export default Module(REFURB_MODULE, {
  service: RefurbModuleService,
})
