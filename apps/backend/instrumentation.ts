import * as Sentry from "@sentry/node"
import { registerOtel } from "@medusajs/medusa"
import { OTLPTraceExporter } from "@opentelemetry/exporter-trace-otlp-http"

/**
 * Medusa instrumentation hook (`TECH_SPEC.md` §9 observability baseline).
 * When SENTRY_DSN is set, traces go to Sentry via OpenTelemetry and API errors
 * are captured by the custom error handler in `src/api/middlewares.ts`.
 */
export function register() {
  const dsn = process.env.SENTRY_DSN
  if (!dsn) {
    return
  }

  registerOtel({
    serviceName: "klarone-backend",
    exporter: new OTLPTraceExporter(Sentry.getOtlpTracesEndpoint(dsn)),
    instrument: {
      http: true,
      workflows: true,
      query: true,
      db: true,
    },
  })

  Sentry.init({
    dsn,
    environment: process.env.SENTRY_ENVIRONMENT || process.env.NODE_ENV,
    dataCollection: {
      userInfo: false,
      cookies: false,
      httpHeaders: false,
      httpBodies: [],
      urlQueryParams: false,
      databaseQueryData: false,
      stackFrameVariables: false,
      genAI: { inputs: false, outputs: false },
    },
    integrations: [Sentry.openTelemetryIntegration()],
  })
}
