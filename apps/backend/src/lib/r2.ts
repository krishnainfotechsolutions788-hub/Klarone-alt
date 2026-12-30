import { createHash, createHmac } from "node:crypto";

/**
 * Minimal Cloudflare R2 (S3-compatible) client using SigV4 with no SDK
 * dependency. Used for GST invoice PDFs and return-photo uploads.
 *
 * Env: S3_ENDPOINT, S3_BUCKET, S3_ACCESS_KEY_ID, S3_SECRET_ACCESS_KEY,
 * S3_REGION (default `auto`).
 */
export interface R2Config {
  endpoint: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
  region: string;
}

export function getR2Config(): R2Config | null {
  const endpoint = process.env.S3_ENDPOINT?.trim().replace(/\/+$/, "");
  const bucket = process.env.S3_BUCKET?.trim();
  const accessKeyId = process.env.S3_ACCESS_KEY_ID?.trim() || process.env.S3_ACCESS_KEY?.trim();
  const secretAccessKey =
    process.env.S3_SECRET_ACCESS_KEY?.trim() || process.env.S3_SECRET_KEY?.trim();
  if (!endpoint || !bucket || !accessKeyId || !secretAccessKey) return null;
  return {
    endpoint,
    bucket,
    accessKeyId,
    secretAccessKey,
    region: process.env.S3_REGION?.trim() || "auto",
  };
}

function sha256Hex(value: string | Buffer): string {
  return createHash("sha256").update(value).digest("hex");
}

function hmac(key: string | Buffer, value: string): Buffer {
  return createHmac("sha256", key).update(value).digest();
}

function encodeRfc3986(value: string): string {
  return encodeURIComponent(value).replace(
    /[!'()*]/g,
    (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`
  );
}

function encodeKeyPath(key: string): string {
  return key
    .split("/")
    .filter((part) => part.length > 0)
    .map(encodeRfc3986)
    .join("/");
}

function canonicalQuery(params: Array<[string, string]>): string {
  return params
    .map(([key, value]) => [encodeRfc3986(key), encodeRfc3986(value)] as const)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([key, value]) => `${key}=${value}`)
    .join("&");
}

function amzDates(now: Date): { amzDate: string; dateStamp: string } {
  const iso = now.toISOString().replace(/[:-]|\.\d{3}/g, "");
  return { amzDate: iso, dateStamp: iso.slice(0, 8) };
}

function signingKey(
  secretAccessKey: string,
  dateStamp: string,
  region: string,
  service = "s3"
): Buffer {
  const dateKey = hmac(`AWS4${secretAccessKey}`, dateStamp);
  const regionKey = hmac(dateKey, region);
  const serviceKey = hmac(regionKey, service);
  return hmac(serviceKey, "aws4_request");
}

function objectUrl(config: R2Config, key: string): { url: URL; canonicalUri: string } {
  const base = new URL(config.endpoint);
  const canonicalUri = `/${encodeRfc3986(config.bucket)}/${encodeKeyPath(key)}`;
  return {
    url: new URL(canonicalUri, config.endpoint),
    canonicalUri,
  };
}

function presignUrl(
  config: R2Config,
  method: "GET" | "PUT",
  key: string,
  expiresSeconds: number,
  signedExtraHeaders: Array<[string, string]> = []
): { url: string; expiresAt: string } {
  const now = new Date();
  const { amzDate, dateStamp } = amzDates(now);
  const { url, canonicalUri } = objectUrl(config, key);
  const host = new URL(config.endpoint).host;
  const scope = `${dateStamp}/${config.region}/s3/aws4_request`;
  const expires = Math.max(1, Math.floor(expiresSeconds));

  const query: Array<[string, string]> = [
    ["X-Amz-Algorithm", "AWS4-HMAC-SHA256"],
    ["X-Amz-Credential", `${config.accessKeyId}/${scope}`],
    ["X-Amz-Date", amzDate],
    ["X-Amz-Expires", String(expires)],
    ["X-Amz-SignedHeaders", ["host", ...signedExtraHeaders.map(([k]) => k)].join(";")],
  ];
  const queryString = canonicalQuery(query);

  const headers: Array<[string, string]> = [["host", host], ...signedExtraHeaders];
  headers.sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  const canonicalHeaders = headers.map(([k, v]) => `${k}:${v.trim()}\n`).join("");
  const signedHeaders = headers.map(([k]) => k).join(";");

  const canonicalRequest = [
    method,
    canonicalUri,
    queryString,
    canonicalHeaders,
    signedHeaders,
    "UNSIGNED-PAYLOAD",
  ].join("\n");
  const stringToSign = [
    "AWS4-HMAC-SHA256",
    amzDate,
    scope,
    sha256Hex(canonicalRequest),
  ].join("\n");
  const signature = createHmac(
    "sha256",
    signingKey(config.secretAccessKey, dateStamp, config.region)
  )
    .update(stringToSign)
    .digest("hex");

  return {
    url: `${url.origin}${canonicalUri}?${queryString}&X-Amz-Signature=${signature}`,
    expiresAt: new Date(now.getTime() + expires * 1000).toISOString(),
  };
}

/** Short-lived signed GET URL for private invoice/credit-note PDFs. */
export function presignR2Get(
  key: string,
  expiresSeconds = 900,
  configOverride?: R2Config
): { url: string; expiresAt: string } {
  const config = configOverride ?? getR2Config();
  if (!config) throw new Error("R2_NOT_CONFIGURED");
  return presignUrl(config, "GET", key, expiresSeconds);
}

/** Presigned PUT URL for browser uploads (return photos). */
export function presignR2Put(
  key: string,
  contentType: string,
  expiresSeconds = 600,
  configOverride?: R2Config
): { url: string; expiresAt: string } {
  const config = configOverride ?? getR2Config();
  if (!config) throw new Error("R2_NOT_CONFIGURED");
  return presignUrl(config, "PUT", key, expiresSeconds, [["content-type", contentType]]);
}

const R2_PUT_RETRY_STATUSES = new Set([408, 425, 429, 500, 502, 503, 504]);
const R2_PUT_MAX_ATTEMPTS = 4;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Uploads a private object to R2 with a signed PUT request.
 * Retries transient network/5xx/429 failures with short backoff; each attempt
 * is freshly signed (SigV4 timestamps expire).
 */
export async function putR2Object(
  key: string,
  body: Buffer,
  contentType: string,
  configOverride?: R2Config
): Promise<{ key: string; etag: string | null; size: number }> {
  const config = configOverride ?? getR2Config();
  if (!config) throw new Error("R2_NOT_CONFIGURED");
  const host = new URL(config.endpoint).host;
  const payloadHash = sha256Hex(body);

  let lastError: Error | null = null;
  for (let attempt = 1; attempt <= R2_PUT_MAX_ATTEMPTS; attempt++) {
    const now = new Date();
    const { amzDate, dateStamp } = amzDates(now);
    const { url, canonicalUri } = objectUrl(config, key);
    const scope = `${dateStamp}/${config.region}/s3/aws4_request`;

    const headers: Array<[string, string]> = [
      ["content-type", contentType],
      ["host", host],
      ["x-amz-content-sha256", payloadHash],
      ["x-amz-date", amzDate],
    ];
    headers.sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    const canonicalHeaders = headers.map(([k, v]) => `${k}:${v.trim()}\n`).join("");
    const signedHeaders = headers.map(([k]) => k).join(";");

    const canonicalRequest = [
      "PUT",
      canonicalUri,
      "",
      canonicalHeaders,
      signedHeaders,
      payloadHash,
    ].join("\n");
    const stringToSign = [
      "AWS4-HMAC-SHA256",
      amzDate,
      scope,
      sha256Hex(canonicalRequest),
    ].join("\n");
    const signature = createHmac(
      "sha256",
      signingKey(config.secretAccessKey, dateStamp, config.region)
    )
      .update(stringToSign)
      .digest("hex");

    const requestHeaders: Record<string, string> = {
      "content-type": contentType,
      "x-amz-content-sha256": payloadHash,
      "x-amz-date": amzDate,
      authorization: `AWS4-HMAC-SHA256 Credential=${config.accessKeyId}/${scope}, SignedHeaders=${signedHeaders}, Signature=${signature}`,
    };

    try {
      const res = await fetch(url.toString(), {
        method: "PUT",
        headers: requestHeaders,
        body: new Uint8Array(body),
        signal: AbortSignal.timeout(30000),
      });
      if (res.ok) {
        return {
          key,
          etag: res.headers.get("etag"),
          size: body.length,
        };
      }
      const text = await res.text().catch(() => "");
      const error = new Error(`R2_PUT_FAILED status=${res.status} ${text.slice(0, 200)}`);
      if (!R2_PUT_RETRY_STATUSES.has(res.status) || attempt === R2_PUT_MAX_ATTEMPTS) {
        throw error;
      }
      lastError = error;
    } catch (error) {
      // Re-throw definitive HTTP failures; retry network/timeout errors.
      if (
        error instanceof Error &&
        error.message.startsWith("R2_PUT_FAILED") &&
        !R2_PUT_RETRY_STATUSES.has(Number(/status=(\d+)/.exec(error.message)?.[1] ?? 0))
      ) {
        throw error;
      }
      if (attempt === R2_PUT_MAX_ATTEMPTS) {
        throw error instanceof Error ? error : new Error(String(error));
      }
      lastError = error instanceof Error ? error : new Error(String(error));
    }
    await sleep(250 * 2 ** (attempt - 1));
  }
  throw lastError ?? new Error("R2_PUT_FAILED");
}
