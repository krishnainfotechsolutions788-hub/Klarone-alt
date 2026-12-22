import { loadEnv, defineConfig } from "@medusajs/framework/utils"

loadEnv(process.env.NODE_ENV || "development", process.cwd())

// Cloudflare R2 file storage (Phase 1). Registered only when all R2 values are
// present; otherwise Medusa keeps the default local file provider for dev/CI.
// R2 does not support S3 ACLs, so `acl: false` is required.
const s3PublicUrl = (
  process.env.S3_PUBLIC_URL ||
  process.env.S3_FILE_URL ||
  ""
).replace(/\/+$/, "")

const s3FileModule =
  process.env.S3_BUCKET &&
  process.env.S3_ENDPOINT &&
  process.env.S3_ACCESS_KEY_ID &&
  process.env.S3_SECRET_ACCESS_KEY &&
  s3PublicUrl
    ? {
        resolve: "@medusajs/medusa/file",
        options: {
          providers: [
            {
              resolve: "@medusajs/medusa/file-s3",
              id: "s3",
              options: {
                file_url: s3PublicUrl,
                access_key_id: process.env.S3_ACCESS_KEY_ID,
                secret_access_key: process.env.S3_SECRET_ACCESS_KEY,
                region: process.env.S3_REGION || "auto",
                bucket: process.env.S3_BUCKET,
                endpoint: process.env.S3_ENDPOINT,
                prefix: process.env.S3_PREFIX || undefined,
                acl: false as const,
              },
            },
          ],
        },
      }
    : null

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
    ...(s3FileModule ? [s3FileModule] : []),
  ],
})
