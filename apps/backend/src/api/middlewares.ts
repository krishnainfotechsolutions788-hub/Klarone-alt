import {
  defineMiddlewares,
  errorHandler,
  authenticate,
  MedusaNextFunction,
  MedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http";
import { MedusaError } from "@medusajs/framework/utils";
import * as Sentry from "@sentry/node";

const originalErrorHandler = errorHandler();

/**
 * Captures API route errors in Sentry while keeping Medusa's default error
 * response behaviour (`TECH_SPEC.md` §9).
 *
 * Custom admin routes require an authenticated Medusa admin user. Full
 * role-based permissions and audit logging for admin actions land in Phase 7
 * (`AUTHORIZATION_SPEC.md`).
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
      matcher: "/admin/search*",
      methods: ["GET", "POST", "PATCH", "DELETE"],
      middlewares: [authenticate("user", ["session", "bearer", "api-key"])],
    },
    {
      matcher: "/admin/catalog*",
      methods: ["GET", "POST", "PATCH", "DELETE"],
      middlewares: [authenticate("user", ["session", "bearer", "api-key"])],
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
