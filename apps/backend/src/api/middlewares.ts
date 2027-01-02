import {
  defineMiddlewares,
  errorHandler,
  MedusaNextFunction,
  MedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http";
import { MedusaError } from "@medusajs/framework/utils";
import * as Sentry from "@sentry/node";
import { adminAccessMiddleware } from "../lib/access";

const originalErrorHandler = errorHandler();

/**
 * Captures API route errors in Sentry while keeping Medusa's default error
 * response behaviour (`TECH_SPEC.md` §9).
 *
 * Every `/admin/*` request (core and custom) passes through the Klarone RBAC
 * guard: Medusa admin auth → active `staff_profile` → route→permission mapping
 * (default deny) → per-user rate limit → denial/core-mutation audit.
 */
export default defineMiddlewares({
  routes: [
    {
      matcher: "/hooks/razorpay",
      methods: ["POST"],
      bodyParser: { preserveRawBody: true },
    },
    {
      matcher: "/hooks/shiprocket",
      methods: ["POST"],
      bodyParser: { preserveRawBody: true },
    },
    {
      matcher: "/admin/*",
      methods: ["GET", "POST", "PUT", "PATCH", "DELETE"],
      middlewares: [adminAccessMiddleware],
    },
  ],
  errorHandler: (
    error: MedusaError,
    req: MedusaRequest,
    res: MedusaResponse,
    next: MedusaNextFunction
  ) => {
    if (process.env.SENTRY_DSN) {
      Sentry.captureException(error);
    }
    originalErrorHandler(error, req, res, next);
  },
});
