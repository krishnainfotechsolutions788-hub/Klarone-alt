"use client";

import type { AiOutcomeEventType, AiOutcomeRequest } from "@klarone/shared";

const ANON_COOKIE = "klarone_anon_id";
const ATTRIBUTION_KEY = "klarone_ai_attribution";
const ATTRIBUTION_TTL_MS = 24 * 60 * 60 * 1000;

function randomId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID().replace(/-/g, "");
  }
  return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 12)}`;
}

/**
 * Rotating anonymous visitor id stored in a first-party cookie
 * (`AI_SPEC.md` §10.2). The backend hashes it before storage; it is never PII.
 */
export function getAnonUserId(): string {
  if (typeof document === "undefined") return "anon_ssr_placeholder";
  try {
    const match = document.cookie.match(
      new RegExp(`(?:^|;\\s*)${ANON_COOKIE}=([^;]+)`)
    );
    if (match?.[1]) {
      const existing = decodeURIComponent(match[1]);
      if (existing.length >= 4) return existing;
    }
  } catch {
    // fall through and create a new id
  }
  const id = `anon_${randomId()}`;
  try {
    document.cookie = `${ANON_COOKIE}=${encodeURIComponent(id)}; Max-Age=${
      90 * 24 * 60 * 60
    }; Path=/; SameSite=Lax`;
  } catch {
    // private mode: id stays in memory for this page
  }
  return id;
}

export interface StoredAiAttribution {
  ai_session_id: string;
  ai_turn_id: string | null;
  product_id: string;
  variant_id: string | null;
  ts: number;
}

/** Remembers which AI recommendation led to a PDP visit (used by PDP add-to-cart). */
export function storeAiAttribution(input: {
  ai_session_id: string;
  ai_turn_id: string | null;
  product_id: string;
  variant_id?: string | null;
}): void {
  if (typeof window === "undefined") return;
  try {
    const payload: StoredAiAttribution = {
      ai_session_id: input.ai_session_id,
      ai_turn_id: input.ai_turn_id,
      product_id: input.product_id,
      variant_id: input.variant_id ?? null,
      ts: Date.now(),
    };
    window.sessionStorage.setItem(ATTRIBUTION_KEY, JSON.stringify(payload));
  } catch {
    // storage unavailable — attribution is best effort
  }
}

export function readAiAttribution(productId: string): StoredAiAttribution | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.sessionStorage.getItem(ATTRIBUTION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredAiAttribution>;
    if (!parsed || typeof parsed !== "object") return null;
    if (typeof parsed.ai_session_id !== "string" || !parsed.ai_session_id) return null;
    if (typeof parsed.product_id !== "string" || parsed.product_id !== productId) return null;
    if (typeof parsed.ts !== "number" || Date.now() - parsed.ts > ATTRIBUTION_TTL_MS) {
      return null;
    }
    return {
      ai_session_id: parsed.ai_session_id,
      ai_turn_id: typeof parsed.ai_turn_id === "string" ? parsed.ai_turn_id : null,
      product_id: parsed.product_id,
      variant_id: typeof parsed.variant_id === "string" ? parsed.variant_id : null,
      ts: parsed.ts,
    };
  } catch {
    return null;
  }
}

/**
 * Fire-and-forget outcome telemetry. Uses `navigator.sendBeacon` (the beacon
 * body is sent as `text/plain`, which the BFF parses as JSON) with a
 * `fetch(keepalive)` fallback.
 */
export function sendAiOutcome(input: {
  session_id: string;
  turn_id?: string | null;
  product_id?: string | null;
  event_type: AiOutcomeEventType;
  metadata?: Record<string, unknown>;
}): void {
  if (typeof window === "undefined") return;
  if (!input.session_id) return;
  const payload: AiOutcomeRequest = {
    session_id: input.session_id,
    turn_id: input.turn_id ?? null,
    product_id: input.product_id ?? null,
    event_type: input.event_type,
    metadata: input.metadata ?? {},
  };
  const body = JSON.stringify(payload);
  try {
    if (typeof navigator !== "undefined" && typeof navigator.sendBeacon === "function") {
      const blob = new Blob([body], { type: "text/plain;charset=UTF-8" });
      if (navigator.sendBeacon("/api/ai/outcome", blob)) return;
    }
  } catch {
    // fall through to fetch
  }
  try {
    void fetch("/api/ai/outcome", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body,
      keepalive: true,
    }).catch(() => undefined);
  } catch {
    // telemetry must never break shopping
  }
}
