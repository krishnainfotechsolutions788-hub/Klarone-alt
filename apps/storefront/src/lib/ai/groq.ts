import "server-only";
import { parseAiModelRef } from "@klarone/shared";

const GROQ_CHAT_URL = "https://api.groq.com/openai/v1/chat/completions";

export interface AiChatMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

export interface GroqJsonRequest {
  apiKey: string;
  modelRef: string;
  messages: AiChatMessage[];
  temperature?: number;
  maxTokens?: number;
  timeoutMs?: number;
  reasoningEffort?: "low" | "medium" | "high";
}

export type GroqJsonResult =
  | {
      ok: true;
      content: string;
      tokensIn: number;
      tokensOut: number;
      latencyMs: number;
      modelRef: string;
      modelId: string;
    }
  | {
      ok: false;
      errorKind: "config" | "timeout" | "rate_limit" | "http" | "network" | "invalid_response";
      status?: number;
      retryAfterMs?: number;
      message: string;
      modelRef: string;
    };

function estimateTokens(text: string): number {
  return Math.max(1, Math.ceil(text.length / 4));
}

function messageText(messages: AiChatMessage[]): string {
  return messages.map((message) => message.content).join("\n");
}

function parseRetryAfterMs(header: string | null, body: string): number | undefined {
  const fromBody = body.match(/try again in ([0-9.]+)s/i);
  const fromHeader = Number(header);
  const candidates: number[] = [];
  if (fromBody) candidates.push(Number.parseFloat(fromBody[1]) * 1000);
  if (Number.isFinite(fromHeader) && fromHeader > 0) candidates.push(fromHeader * 1000);
  if (candidates.length === 0) return undefined;
  return Math.max(...candidates);
}

/**
 * Provider adapter for Groq's OpenAI-compatible chat completions endpoint
 * (`AI_SPEC.md` §4, OD-AI01: non-streaming structured JSON call; the
 * orchestrator streams the validated message). Uses plain `fetch` and has no
 * LLM SDK dependency; no retries here so the orchestrator can immediately
 * fall back to the secondary model.
 */
export async function callGroqJson(input: GroqJsonRequest): Promise<GroqJsonResult> {
  const { provider, model } = parseAiModelRef(input.modelRef);
  if (provider !== "groq" || !model || !input.apiKey) {
    return {
      ok: false,
      errorKind: "config",
      message: `Unsupported or unconfigured model ${input.modelRef}`,
      modelRef: input.modelRef,
    };
  }

  const isGptOss = /gpt-oss/i.test(model);
  const requestBody: Record<string, unknown> = {
    model,
    messages: input.messages,
    temperature: input.temperature ?? 0.2,
    max_tokens: input.maxTokens ?? 800,
    response_format: { type: "json_object" },
    stream: false,
    ...(isGptOss ? { reasoning_effort: input.reasoningEffort ?? "low" } : {}),
  };

  const started = performance.now();
  let response: Response;
  try {
    response = await fetch(GROQ_CHAT_URL, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${input.apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(requestBody),
      signal: AbortSignal.timeout(input.timeoutMs ?? 8000),
    });
  } catch (error) {
    const name = (error as { name?: string })?.name ?? "";
    const isTimeout =
      name === "TimeoutError" || name === "AbortError" || /aborted|timeout/i.test(String(error));
    return {
      ok: false,
      errorKind: isTimeout ? "timeout" : "network",
      message: isTimeout ? "LLM request timed out" : "LLM request failed",
      modelRef: input.modelRef,
    };
  }

  if (!response.ok) {
    const bodyText = await response.text().catch(() => "");
    if (response.status === 429) {
      return {
        ok: false,
        errorKind: "rate_limit",
        status: 429,
        retryAfterMs: parseRetryAfterMs(response.headers.get("retry-after"), bodyText),
        message: "LLM rate limit reached",
        modelRef: input.modelRef,
      };
    }
    const detail = bodyText.replace(/\s+/g, " ").trim().slice(0, 240);
    return {
      ok: false,
      errorKind: "http",
      status: response.status,
      message: `LLM request failed (${response.status})${detail ? `: ${detail}` : ""}`,
      modelRef: input.modelRef,
    };
  }

  let payload: {
    choices?: Array<{ message?: { content?: unknown } }>;
    usage?: { prompt_tokens?: number; completion_tokens?: number };
  } | null;
  try {
    payload = (await response.json()) as typeof payload;
  } catch {
    return {
      ok: false,
      errorKind: "invalid_response",
      message: "LLM response was not JSON",
      modelRef: input.modelRef,
    };
  }
  const content = payload?.choices?.[0]?.message?.content;
  if (typeof content !== "string" || !content.trim()) {
    return {
      ok: false,
      errorKind: "invalid_response",
      message: "LLM returned an empty response",
      modelRef: input.modelRef,
    };
  }
  const usage = payload?.usage;
  const tokensIn =
    Number.isFinite(Number(usage?.prompt_tokens)) && Number(usage?.prompt_tokens) > 0
      ? Number(usage?.prompt_tokens)
      : estimateTokens(messageText(input.messages));
  const tokensOut =
    Number.isFinite(Number(usage?.completion_tokens)) && Number(usage?.completion_tokens) > 0
      ? Number(usage?.completion_tokens)
      : estimateTokens(content);

  return {
    ok: true,
    content,
    tokensIn,
    tokensOut,
    latencyMs: Math.round(performance.now() - started),
    modelRef: input.modelRef,
    modelId: model,
  };
}

/** Extracts the first JSON object from model output (tolerates code fences/prose). */
export function parseModelJson(content: string): unknown | null {
  const trimmed = content.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  try {
    return JSON.parse(trimmed);
  } catch {
    const start = trimmed.indexOf("{");
    const end = trimmed.lastIndexOf("}");
    if (start >= 0 && end > start) {
      try {
        return JSON.parse(trimmed.slice(start, end + 1));
      } catch {
        return null;
      }
    }
    return null;
  }
}
