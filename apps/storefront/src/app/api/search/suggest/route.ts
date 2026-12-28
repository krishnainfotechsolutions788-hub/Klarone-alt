import { NextRequest, NextResponse } from "next/server";
import { ratelimit } from "@/lib/redis";

/**
 * GET /api/search/suggest?q=
 * Instant search overlay endpoint (public, rate-limited 60/min per IP).
 * Proxies to internal `/store/search` with a small limit and returns top 5
 * products + suggestions for the header overlay.
 */
export async function GET(req: NextRequest) {
  const ip = req.headers.get("x-forwarded-for") ?? "anonymous";

  // Rate limit only when Redis is configured (production/staging).
  if (ratelimit) {
    const { success, reset } = await ratelimit.limit(`search:suggest:${ip}`);

    if (!success) {
      return NextResponse.json(
        { error: { code: "RATE_LIMITED", message: "Too many requests" } },
        { status: 429, headers: { "Retry-After": String(Math.ceil((reset - Date.now()) / 1000)) } }
      );
    }
  }

  const { searchParams } = new URL(req.url);
  const q = searchParams.get("q") ?? "";

  if (!q.trim()) {
    return NextResponse.json({ products: [], suggestions: [], zero_result: false });
  }

  const backendUrl = process.env.MEDUSA_BACKEND_URL?.replace(/\/+$/, "");
  const internalKey = process.env.KLARONE_INTERNAL_KEY;
  const publishableKey = process.env.MEDUSA_PUBLISHABLE_KEY;

  if (!backendUrl || !internalKey || !publishableKey) {
    return NextResponse.json(
      { error: { code: "CONFIG_MISSING", message: "Search not configured" } },
      { status: 503 }
    );
  }

  try {
    const res = await fetch(
      `${backendUrl}/store/search?q=${encodeURIComponent(q)}&limit=5&facets=false`,
      {
        headers: {
          "Content-Type": "application/json",
          "x-publishable-api-key": publishableKey,
          "x-klarone-internal-key": internalKey,
        },
        // Short cache for instant overlay; revalidated on index_version change.
        next: { revalidate: 30, tags: ["search-suggest"] },
      }
    );

    if (!res.ok) {
      throw new Error(`Backend search error: ${res.status}`);
    }

    const data = await res.json();
    return NextResponse.json({
      products: data.products ?? [],
      suggestions: data.suggestions ?? [],
      zero_result: data.zero_result ?? false,
    });
  } catch (error: unknown) {
    console.error(
      "[search/suggest] error:",
      error instanceof Error ? error.message : error
    );
    return NextResponse.json(
      { error: { code: "SEARCH_FAILED", message: "Search temporarily unavailable" } },
      { status: 503 }
    );
  }
}