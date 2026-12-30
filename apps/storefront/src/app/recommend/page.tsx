import { Metadata } from "next";
import Link from "next/link";
import { Header } from "@/components/header";
import { Footer } from "@/components/footer";
import { Badge } from "@/components/ui/badge";
import { AiChat } from "@/components/ai/ai-chat";
import { AI_DISCLAIMER } from "@klarone/shared";
import { ArrowRight, Shield, Sparkles } from "lucide-react";

export const metadata: Metadata = {
  title: "AI Laptop Recommendation — Klarone",
  description:
    "Not sure which refurbished laptop to pick? Tell Klarone AI what you'll use it for and your budget. It asks 1–2 plain-language questions, then shows the best in-stock matches with honest reasons.",
  alternates: { canonical: "/recommend" },
  openGraph: {
    title: "AI Laptop Recommendation — Klarone",
    description:
      "Tell Klarone AI how you'll use your laptop and your budget. Get up to three real, in-stock refurbished matches with plain-language explanations.",
    type: "website",
    url: "/recommend",
  },
};

interface RecommendPageProps {
  searchParams: Promise<{ q?: string | string[] }>;
}

export default async function RecommendPage({ searchParams }: RecommendPageProps) {
  const params = await searchParams;
  const initialQuery = typeof params.q === "string" ? params.q.trim().slice(0, 1000) : "";

  return (
    <div className="min-h-screen bg-cream-50">
      <Header />

      <main>
        <section className="relative overflow-hidden bg-forest-950 pb-28 pt-12 text-cream-50 md:pb-36 md:pt-16">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -right-20 -top-24 h-72 w-72 rounded-full bg-lime-400/15 blur-3xl"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -bottom-24 -left-16 h-64 w-64 rounded-full bg-sage-300/10 blur-3xl"
          />
          <div className="container relative mx-auto max-w-3xl px-4 text-center">
            <Badge variant="lime" className="mb-4 gap-1.5">
              <Sparkles className="h-3 w-3" aria-hidden="true" />
              AI laptop matchmaker
            </Badge>
            <h1 className="text-balance font-heading text-4xl leading-tight md:text-5xl lg:text-6xl">
              Tell us how you&apos;ll use it.{" "}
              <span className="text-lime-400 italic">We&apos;ll narrow the shelf.</span>
            </h1>
            <p className="mx-auto mt-4 max-w-2xl text-base text-sage-200 md:text-lg">
              A few plain questions. Up to three real, in-stock refurbished laptops — with honest
              reasons and trade-offs, not spec sheets.
            </p>
          </div>
        </section>

        <div className="container mx-auto px-4 pb-16">
          <div className="relative z-10 mx-auto -mt-20 max-w-3xl md:-mt-24">
            <AiChat
              variant="page"
              entryPoint={initialQuery ? "search" : "direct"}
              initialDraft={initialQuery}
              pageContext={initialQuery ? { source: "recommend_query", query: initialQuery } : undefined}
            />
          </div>

          <div className="mx-auto mt-8 grid max-w-3xl gap-3 sm:grid-cols-3">
            <div className="rounded-2xl border border-sage-200 bg-white p-4">
              <Shield className="h-5 w-5 text-forest-700" aria-hidden="true" />
              <p className="mt-2 text-sm font-semibold text-forest-950">Real stock only</p>
              <p className="mt-1 text-xs leading-relaxed text-forest-600">
                Matches come from current in-stock units with real prices, grades and battery
                health shown on every card.
              </p>
            </div>
            <div className="rounded-2xl border border-sage-200 bg-white p-4">
              <Sparkles className="h-5 w-5 text-forest-700" aria-hidden="true" />
              <p className="mt-2 text-sm font-semibold text-forest-950">Honest reasons</p>
              <p className="mt-1 text-xs leading-relaxed text-forest-600">
                Every pick explains why it fits and what to keep in mind before you decide.
              </p>
            </div>
            <div className="rounded-2xl border border-sage-200 bg-white p-4">
              <ArrowRight className="h-5 w-5 text-forest-700" aria-hidden="true" />
              <p className="mt-2 text-sm font-semibold text-forest-950">Still useful if AI is busy</p>
              <p className="mt-1 text-xs leading-relaxed text-forest-600">
                If AI is unavailable, you still get matches based on your stated requirements from
                our catalog.
              </p>
            </div>
          </div>

          <div className="mx-auto mt-6 flex max-w-3xl flex-col items-center justify-between gap-3 rounded-2xl border border-sage-200 bg-sage-100/60 px-4 py-3 text-xs text-forest-600 sm:flex-row">
            <span>{AI_DISCLAIMER}</span>
            <Link
              href="/laptops"
              className="shrink-0 font-medium text-forest-800 underline underline-offset-4 hover:text-forest-950"
            >
              Or browse all laptops
            </Link>
          </div>
        </div>
      </main>

      <Footer />
    </div>
  );
}
