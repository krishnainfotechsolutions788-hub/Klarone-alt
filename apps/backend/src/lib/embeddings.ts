import { createHash } from "node:crypto";

/**
 * Embedding provider wrapper (`SEARCH_SPEC.md` §5.3, §9, OD-S01/OD-T02).
 *
 * Provisional provider: Gemini `gemini-embedding-001` at 768 dimensions
 * (matches `search_document.embedding vector(768)`). If `GEMINI_API_KEY` is
 * missing or the call fails/times out, `embedText` returns `null` and callers
 * skip the semantic channel/embedding gracefully — keyword + trigram search
 * keeps working.
 */
export const EMBEDDING_DIMENSION = Math.max(
  128,
  Number(process.env.GEMINI_EMBEDDING_DIMENSION || 768)
);

export function embeddingModel(): string {
  return process.env.GEMINI_EMBEDDING_MODEL || "gemini-embedding-001";
}

export function isEmbeddingConfigured(): boolean {
  return Boolean(process.env.GEMINI_API_KEY);
}

let warnedMissing = false;
let warnedFailure = false;

export type EmbeddingTaskType = "RETRIEVAL_DOCUMENT" | "RETRIEVAL_QUERY";

export async function embedText(
  text: string,
  taskType: EmbeddingTaskType = "RETRIEVAL_DOCUMENT",
  options: { timeoutMs?: number } = {}
): Promise<number[] | null> {
  const apiKey = process.env.GEMINI_API_KEY;
  const input = String(text ?? "").trim();
  if (!input) return null;
  if (!apiKey) {
    if (!warnedMissing) {
      warnedMissing = true;
      console.warn("[search] GEMINI_API_KEY not set — embedding channel skipped");
    }
    return null;
  }

  const model = embeddingModel();
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), options.timeoutMs ?? 6000);
  try {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1/models/${model}:embedContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          model: `models/${model}`,
          content: { parts: [{ text: input.slice(0, 8000) }] },
          taskType,
          outputDimensionality: EMBEDDING_DIMENSION,
        }),
        signal: controller.signal,
      }
    );
    if (!res.ok) {
      if (!warnedFailure) {
        warnedFailure = true;
        console.warn(`[search] embedding request failed with status ${res.status} — skipping`);
      }
      return null;
    }
    const json = (await res.json()) as { embedding?: { values?: number[] } } | any;
    const values = json?.embedding?.values;
    if (!Array.isArray(values) || values.length === 0) return null;
    if (values.length !== EMBEDDING_DIMENSION) {
      // Provider returned a different dimension; truncate/pad defensively.
      if (values.length > EMBEDDING_DIMENSION) return values.slice(0, EMBEDDING_DIMENSION);
      return [...values, ...Array(EMBEDDING_DIMENSION - values.length).fill(0)];
    }
    return values;
  } catch (error: any) {
    if (!warnedFailure) {
      warnedFailure = true;
      console.warn(
        `[search] embedding request failed (${error?.name ?? "error"}) — skipping semantic channel`
      );
    }
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

/** Formats a numeric vector for pgvector `$n::vector` bindings. */
export function vectorLiteral(values: number[]): string {
  return `[${values.map((value) => (Number.isFinite(value) ? value : 0)).join(",")}]`;
}

// Small per-process query-embedding cache (OD-S07). Upstash caching of full
// search responses is keyed by index_version; this avoids re-embedding the
// same query text on repeated requests.
const queryCache = new Map<string, { value: number[]; expiresAt: number }>();
const QUERY_CACHE_TTL_MS = 10 * 60 * 1000;
const QUERY_CACHE_MAX = 300;

export async function embedQuery(normalizedQuery: string): Promise<number[] | null> {
  const key = createHash("sha256").update(normalizedQuery).digest("hex");
  const cached = queryCache.get(key);
  if (cached && cached.expiresAt > Date.now()) return cached.value;

  const values = await embedText(normalizedQuery, "RETRIEVAL_QUERY", { timeoutMs: 4000 });
  if (values) {
    if (queryCache.size >= QUERY_CACHE_MAX) {
      const oldest = queryCache.keys().next().value;
      if (oldest) queryCache.delete(oldest);
    }
    queryCache.set(key, { value: values, expiresAt: Date.now() + QUERY_CACHE_TTL_MS });
  }
  return values;
}
