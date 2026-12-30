import "server-only";
import {
  DEFAULT_AI_CONFIG,
  type AiCandidate,
  type AiCandidatesResponse,
  type AiConfig,
  type AiConstraints,
  type AiFeedbackRequest,
  type AiOutcomeRequest,
  type AiPromptPayload,
  type AiSessionContext,
  type AiUsageToday,
} from "@klarone/shared";
import { backendRequest } from "@/lib/server/http";
import { getRedis } from "@/lib/redis";
import { LOCAL_FALLBACK_PROMPT } from "./prompts";

const CONFIG_CACHE_KEY = "ai:config";
const CONFIG_CACHE_TTL_SECONDS = 5;
const PROMPT_CACHE_TTL_SECONDS = 300;

async function readJson(res: Response): Promise<Record<string, unknown> | null> {
  const text = await res.text();
  if (!text) return null;
  try {
    const parsed: unknown = JSON.parse(text);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

export async function fetchAiConfig(): Promise<AiConfig> {
  const redis = getRedis();
  if (redis) {
    try {
      const cached = await redis.get<AiConfig>(CONFIG_CACHE_KEY);
      if (cached && typeof cached === "object" && "kill_switch" in cached) {
        return { ...DEFAULT_AI_CONFIG, ...cached };
      }
    } catch {
      // fall through to backend
    }
  }
  const res = await backendRequest("/store/ai/config", { internal: true, timeoutMs: 5000 });
  if (!res.ok) throw new Error(`AI config failed (${res.status})`);
  const data = await readJson(res);
  if (!data || typeof data !== "object") throw new Error("AI config returned invalid data");
  const config: AiConfig = { ...DEFAULT_AI_CONFIG, ...(data as Partial<AiConfig>) };
  if (redis) {
    try {
      await redis.set(CONFIG_CACHE_KEY, config, { ex: CONFIG_CACHE_TTL_SECONDS });
    } catch {
      // best effort
    }
  }
  return config;
}

export async function fetchAiPrompt(version: string): Promise<AiPromptPayload> {
  const redis = getRedis();
  const cacheKey = `ai:prompt:${version}`;
  if (redis) {
    try {
      const cached = await redis.get<AiPromptPayload>(cacheKey);
      if (cached && typeof cached === "object" && cached.version) return cached;
    } catch {
      // fall through
    }
  }
  try {
    const res = await backendRequest(
      `/store/ai/prompt?version=${encodeURIComponent(version)}`,
      { internal: true, timeoutMs: 5000 }
    );
    if (res.ok) {
      const data = await readJson(res);
      if (data && typeof data.system_prompt === "string") {
        const prompt = data as unknown as AiPromptPayload;
        if (redis) {
          try {
            await redis.set(cacheKey, prompt, { ex: PROMPT_CACHE_TTL_SECONDS });
          } catch {
            // best effort
          }
        }
        return prompt;
      }
    }
  } catch (error) {
    console.warn("[ai] prompt fetch failed, using bundled fallback", error);
  }
  return LOCAL_FALLBACK_PROMPT;
}

export async function fetchAiUsageToday(): Promise<AiUsageToday | null> {
  try {
    const res = await backendRequest("/store/ai/usage", { internal: true, timeoutMs: 3000 });
    if (!res.ok) return null;
    const data = await readJson(res);
    if (!data || typeof data !== "object") return null;
    return data as unknown as AiUsageToday;
  } catch {
    return null;
  }
}

export async function createAiSessionRemote(input: {
  anon_user_id: string;
  entry_point: string;
  prompt_version: string;
  primary_model: string;
}): Promise<{ session_id: string }> {
  const res = await backendRequest("/store/ai/sessions", {
    method: "POST",
    internal: true,
    body: input,
    timeoutMs: 6000,
  });
  const data = await readJson(res);
  if (!res.ok || !data?.session_id) {
    throw new Error(`AI session create failed (${res.status})`);
  }
  return { session_id: String(data.session_id) };
}

export async function fetchAiSessionContext(
  sessionId: string
): Promise<AiSessionContext | null> {
  const res = await backendRequest(
    `/store/ai/sessions/${encodeURIComponent(sessionId)}`,
    { internal: true, timeoutMs: 6000 }
  );
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`AI session fetch failed (${res.status})`);
  const data = await readJson(res);
  if (!data) return null;
  return data as unknown as AiSessionContext;
}

export async function fetchAiCandidates(input: {
  session_id: string;
  query_text: string;
  constraints: AiConstraints;
  limit: number;
}): Promise<AiCandidatesResponse> {
  const res = await backendRequest("/store/ai/candidates", {
    method: "POST",
    internal: true,
    body: input,
    timeoutMs: 15000,
  });
  const data = await readJson(res);
  if (!res.ok || !data || !Array.isArray(data.candidates)) {
    throw new Error(`AI candidates failed (${res.status})`);
  }
  return data as unknown as AiCandidatesResponse;
}

export interface TurnLogPayload {
  turn_id?: string;
  turn_index?: number;
  user_message_redacted: string;
  assistant_message_redacted: string;
  extracted_constraints: Record<string, unknown>;
  filters_applied: Record<string, unknown>;
  candidate_count: number;
  candidates: Array<Pick<AiCandidate, "product_id" | "variant_id" | "rank" | "score" | "price_paise">>;
  top_product_ids: string[];
  prompt_version: string;
  model_id: string;
  fallback_level: number;
  latency_ms: number;
  first_token_ms: number | null;
  tokens_in: number;
  tokens_out: number;
  estimated_cost_usd_micros: number;
  error_code: string | null;
  guardrail_flags: string[];
}

export async function logAiTurnRemote(
  sessionId: string,
  payload: TurnLogPayload
): Promise<void> {
  const res = await backendRequest(
    `/store/ai/sessions/${encodeURIComponent(sessionId)}/turns`,
    { method: "POST", internal: true, body: payload, timeoutMs: 8000 }
  );
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    console.warn(`[ai] turn log failed (${res.status}): ${text.slice(0, 200)}`);
  }
}

export async function recordAiFeedbackRemote(
  sessionId: string,
  payload: Omit<AiFeedbackRequest, "session_id">
): Promise<{ ok: boolean; status: number; data: Record<string, unknown> | null }> {
  const res = await backendRequest(
    `/store/ai/sessions/${encodeURIComponent(sessionId)}/feedback`,
    { method: "POST", internal: true, body: payload, timeoutMs: 6000 }
  );
  const data = await readJson(res);
  return { ok: res.ok, status: res.status, data };
}

export async function recordAiOutcomeRemote(
  payload: AiOutcomeRequest
): Promise<{ ok: boolean; status: number; data: Record<string, unknown> | null }> {
  const res = await backendRequest("/store/ai/outcomes", {
    method: "POST",
    internal: true,
    body: payload,
    timeoutMs: 5000,
  });
  const data = await readJson(res);
  return { ok: res.ok, status: res.status, data };
}
