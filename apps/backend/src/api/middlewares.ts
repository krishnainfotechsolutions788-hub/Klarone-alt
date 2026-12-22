import {
  defineMiddlewares,
  errorHandler,
  MedusaNextFunction,
  MedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"
import { MedusaError } from "@medusajs/framework/utils"
import * as Sentry from "@sentry/node"

const originalErrorHandler = errorHandler()

/**
 * Captures API route errors in Sentry while keeping Medusa's default error
 * response behaviour (`TECH_SPEC.md` §9).
 */
export default defineMiddlewares({
  errorHandler: (
    error: MedusaError,
    req: MedusaRequest,
    res: MedusaResponse,
    next: MedusaNextFunction
  ) => {
    if (process.env.SENTRY_DSN) {
      Sentry.captureException(error)
    }
    originalErrorHandler(error, req, res, next)
  },
})
