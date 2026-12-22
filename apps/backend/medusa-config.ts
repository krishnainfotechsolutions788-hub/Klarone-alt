import { loadEnv, defineConfig } from "@medusajs/framework/utils"

loadEnv(process.env.NODE_ENV || "development", process.cwd())

module.exports = defineConfig({
  projectConfig: {
    databaseUrl: process.env.DATABASE_URL,
    http: {
      storeCors: process.env.STORE_CORS || "http://localhost:3000",
      adminCors:
        process.env.ADMIN_CORS || "http://localhost:9000,http://localhost:7001",
      authCors:
        process.env.AUTH_CORS || "http://localhost:3000,http://localhost:9000",
      jwtSecret: process.env.JWT_SECRET || "supersecret",
      cookieSecret: process.env.COOKIE_SECRET || "supersecret",
    },
    workerMode:
      (process.env.MEDUSA_WORKER_MODE as
        | "shared"
        | "worker"
        | "server"
        | undefined) || "shared",
  },
  admin: {
    backendUrl: process.env.MEDUSA_BACKEND_URL || "http://localhost:9000",
    disable: process.env.DISABLE_MEDUSA_ADMIN === "true",
  },
  // Custom Klarone modules (DATABASE_SCHEMA.md). Empty in Phase 1; models and
  // migrations are added in the phase that owns each module (refurb Phase 2,
  // search Phase 3, ai Phase 5, access/ops Phase 7, platform as integrations land).
  modules: [
    { resolve: "./src/modules/refurb" },
    { resolve: "./src/modules/search" },
    { resolve: "./src/modules/ai" },
    { resolve: "./src/modules/access" },
    { resolve: "./src/modules/ops" },
    { resolve: "./src/modules/platform" },
  ],
})
