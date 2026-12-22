import type { ExecArgs } from "@medusajs/framework/types"
import { Modules } from "@medusajs/framework/utils"

// 1x1 transparent PNG.
const TINY_PNG_BASE64 =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII="

/**
 * Storage healthcheck: uploads a tiny PNG through Medusa's file module (so it
 * exercises the active provider — Cloudflare R2 when S3_* is set, local file
 * storage otherwise), fetches the returned public URL, and deletes the test
 * object again.
 *
 * Run: pnpm --filter @klarone/backend check:storage
 */
export default async function storageCheck({ container }: ExecArgs) {
  const fileModule = container.resolve(Modules.FILE)
  const [file] = await fileModule.createFiles([
    {
      filename: `klarone-storage-check-${Date.now()}.png`,
      mimeType: "image/png",
      content: TINY_PNG_BASE64,
    },
  ])

  // eslint-disable-next-line no-console
  console.log(`[storage-check] uploaded id=${file.id}`)
  // eslint-disable-next-line no-console
  console.log(`[storage-check] url=${file.url}`)

  let ok = false
  try {
    const res = await fetch(file.url)
    const bytes = res.ok ? (await res.arrayBuffer()).byteLength : 0
    // eslint-disable-next-line no-console
    console.log(
      `[storage-check] public GET status=${res.status} type=${res.headers.get("content-type")} bytes=${bytes}`
    )
    ok = res.ok && bytes > 0
  } finally {
    await fileModule.deleteFiles(file.id)
    // eslint-disable-next-line no-console
    console.log(`[storage-check] deleted id=${file.id}`)
  }

  if (!ok) {
    throw new Error("[storage-check] public URL did not return the uploaded file")
  }
  // eslint-disable-next-line no-console
  console.log("[storage-check] OK")
}
