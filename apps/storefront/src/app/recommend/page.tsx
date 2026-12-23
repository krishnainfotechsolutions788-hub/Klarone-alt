import { Metadata } from "next";
import { Header } from "@/components/header";
import { Footer } from "@/components/footer";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ArrowRight, Bot, HelpCircle, Sparkles, Shield, Clock, Users, Brain } from "lucide-react";
import Link from "next/link";

export const metadata: Metadata = {
  title: "AI Laptop Recommendation — Klarone (Coming Soon)",
  description: "Not sure which laptop to pick? Our AI recommender will ask 1–2 questions and show you the top 3 matches with plain-language explanations. Coming in Phase 5.",
};

const QUESTIONS = [
  {
    id: "budget",
    question: "What's your budget?",
    type: "radio",
    options: [
      { value: "under-30000", label: "Under ₹30,000", desc: "Basic browsing, documents, classes" },
      { value: "30000-50000", label: "₹30,000 – ₹50,000", desc: "Multitasking, light gaming, creative work" },
      { value: "50000-80000", label: "₹50,000 – ₹80,000", desc: "Heavy multitasking, gaming, video editing" },
      { value: "above-80000", label: "Above ₹80,000", desc: "Professional workstations, high-end gaming" },
    ],
  },
  {
    id: "use_case",
    question: "What will you mainly use it for?",
    type: "radio",
    options: [
      { value: "student", label: "College / Study", desc: "Classes, assignments, research, video calls" },
      { value: "business", label: "Office Work", desc: "Email, spreadsheets, meetings, travel" },
      { value: "gaming", label: "Gaming", desc: "AAA titles, esports, streaming" },
      { value: "creator", label: "Creative Work", desc: "Photo/video editing, design, coding" },
      { value: "lightweight", label: "Daily Carry", desc: "Light weight, long battery, commuting" },
    ],
  },
];

const HOW_IT_WORKS = [
  { icon: HelpCircle, title: "1–2 Simple Questions", desc: "No technical jargon — just tell us your budget and main use case." },
  { icon: Brain, title: "Deterministic Base Filter", desc: "We filter in-stock laptops matching your criteria using SQL — no hallucination." },
  { icon: Sparkles, title: "LLM Ranks Top 3", desc: "Groq LLM explains why each pick fits you, with pros/cons in plain language." },
  { icon: Shield, title: "Hard Cap: 3 Questions", desc: "Session ends after 3 questions max. You can always skip to see results." },
  { icon: Clock, title: "Instant Results", desc: "Sub-second response — no waiting for API calls to complete." },
  { icon: Users, title: "Eval-Gated Launch", desc: "Only ships when automated evals pass ≥90% on golden test cases." },
];

const FALLBACK_TIERS = [
  { tier: 1, name: "Rule-Based Scoring", desc: "Weighted scoring on price fit, grade, battery, warranty, use-case match." },
  { tier: 2, name: "Curated Bundles", desc: "Pre-built \"Best for Student\", \"Best for Gaming\" bundles with human review." },
  { tier: 3, name: "Human Concierge", desc: "Email/WhatsApp callback from a Klarone advisor within 2 hours." },
];

export default function RecommendPage() {
  return (
    <div className="min-h-screen bg-cream-50">
      <Header />

      <main className="container mx-auto px-4 py-12 md:py-20">
        {/* Hero */}
        <section className="text-center max-w-3xl mx-auto mb-16">
          <Badge variant="lime" className="mb-4 inline-flex items-center gap-1">
            <Bot className="h-3 w-3" />
            Coming in Phase 5
          </Badge>
          <h1 className="text-4xl md:text-5xl lg:text-6xl font-heading font-bold text-forest-950 text-balance mb-6">
            Not sure which laptop to pick?
            <br />
            <span className="text-forest-700">Ask our AI recommender.</span>
          </h1>
          <p className="text-lg md:text-xl text-forest-600 max-w-2xl mx-auto">
            Answer 1–2 plain-language questions. Get 3 ranked recommendations with honest explanations —
            no spec knowledge needed, no fake reviews, no upsell.
          </p>
          <div className="mt-8 flex flex-col sm:flex-row items-center justify-center gap-4">
            <Button variant="outline" size="lg" className="gap-2" disabled>
              <Bot className="h-5 w-5" />
              Try AI Recommend (disabled)
            </Button>
            <Link href="/laptops">
              <Button variant="ghost" size="lg" className="gap-2">
                Browse manually instead
                <ArrowRight className="h-4 w-4" />
              </Button>
            </Link>
          </div>
        </section>

        {/* Demo flow */}
        <section className="mb-16">
          <h2 className="text-3xl font-heading font-bold text-forest-950 text-center mb-10">How it will work</h2>
          <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-6">
            {HOW_IT_WORKS.map((step) => (
              <Card key={step.title} className="h-full">
                <CardContent className="p-6">
                  <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-lime-400 text-forest-950 mb-4">
                    <step.icon className="h-6 w-6" />
                  </div>
                  <h3 className="font-heading font-semibold text-forest-950 mb-2">{step.title}</h3>
                  <p className="text-forest-600">{step.desc}</p>
                </CardContent>
              </Card>
            ))}
          </div>
        </section>

        {/* Demo questions */}
        <section className="mb-16">
          <h2 className="text-3xl font-heading font-bold text-forest-950 text-center mb-10">Example questions</h2>
          <div className="grid md:grid-cols-2 gap-8 max-w-4xl mx-auto">
            {QUESTIONS.map((q) => (
              <Card key={q.id} className="overflow-hidden">
                <CardHeader className="pb-2">
                  <CardTitle className="text-lg">{q.question}</CardTitle>
                </CardHeader>
                <CardContent className="space-y-3">
                  {q.options.map((opt) => (
                    <label
                      key={opt.value}
                      className="flex items-start gap-3 p-3 rounded-lg border border-sage-200 bg-white hover:border-lime-400 cursor-pointer transition-colors"
                    >
                      <input type="radio" name={q.id} disabled className="mt-1 h-4 w-4 text-lime-500" />
                      <div>
                        <p className="font-medium text-forest-950">{opt.label}</p>
                        <p className="text-sm text-forest-600">{opt.desc}</p>
                      </div>
                    </label>
                  ))}
                </CardContent>
              </Card>
            ))}
          </div>
        </section>

        {/* Fallback tiers */}
        <section className="mb-16">
          <h2 className="text-3xl font-heading font-bold text-forest-950 text-center mb-10">Three fallback tiers (kill-switch design)</h2>
          <div className="grid md:grid-cols-3 gap-6 max-w-4xl mx-auto">
            {FALLBACK_TIERS.map((tier) => (
              <Card key={tier.tier} className="relative overflow-hidden">
                <div className="absolute top-0 right-0 w-16 h-16 rounded-full bg-lime-400/20" />
                <CardContent className="p-6 relative">
                  <div className="flex items-center gap-2 mb-3">
                    <span className="text-2xl font-heading font-bold text-forest-700">Tier {tier.tier}</span>
                    <Badge variant="lime">{tier.name}</Badge>
                  </div>
                  <p className="text-forest-600">{tier.desc}</p>
                </CardContent>
              </Card>
            ))}
          </div>
          <p className="mt-6 text-center text-sm text-forest-500">
            If LLM confidence &lt; threshold → Tier 1. If Tier 1 score tie → Tier 2. If no match → Tier 3 (human callback).
            <br />
            <span className="text-destructive">Kill switch:</span> Feature flag `AI_RECOMMEND_ENABLED=false` disables entirely.
          </p>
        </section>

        {/* What you'll see */}
        <section className="mb-16">
          <h2 className="text-3xl font-heading font-bold text-forest-950 text-center mb-10">What the results look like</h2>
          <div className="max-w-3xl mx-auto">
            <Card className="border-l-4 border-lime-400">
              <CardHeader>
                <div className="flex items-center gap-2">
                  <Sparkles className="h-5 w-5 text-lime-500" />
                  <CardTitle>Top 3 Recommendations for You</CardTitle>
                </div>
              </CardHeader>
              <CardContent className="space-y-4">
                {[1, 2, 3].map((n) => (
                  <div key={n} className="p-4 rounded-lg bg-sage-50 border border-sage-200">
                    <div className="flex items-start justify-between gap-4">
                      <div className="flex-1">
                        <div className="flex items-center gap-2 mb-1">
                          <span className="text-lg font-heading font-bold text-forest-950">#{n}</span>
                          <Badge variant={n === 1 ? "lime" : "sage"}>Match Score: {95 - (n - 1) * 5}%</Badge>
                        </div>
                        <p className="text-forest-700">
                          <strong className="text-forest-950">Dell Latitude 5420 (Grade B)</strong> — i5-1145G7, 16 GB RAM, 512 GB SSD.{" "}
                          <span className="text-lime-600 font-medium">Perfect for office work:</span> excellent keyboard, all-day battery (84% health), 6-month warranty.
                          Priced at ₹31,999 (MRP ₹72,990) — 56% off.
                        </p>
                      </div>
                      <Link href="/products/dell-latitude-5420-i5-16gb">
                        <Button variant="outline" size="sm">View details</Button>
                      </Link>
                    </div>
                  </div>
                ))}
              </CardContent>
            </Card>
          </div>
        </section>

        {/* Trust note */}
        <section className="max-w-2xl mx-auto text-center">
          <Card className="bg-forest-950 text-cream-50 border-lime-400">
            <CardContent className="pt-8">
              <Shield className="h-10 w-10 mx-auto text-lime-400 mb-4" />
              <h3 className="text-2xl font-heading font-bold mb-3">No fake reviews. No hidden fees.</h3>
              <p className="text-sage-200 max-w-md mx-auto">
                Every recommendation is based on real in-stock inventory. We show battery health, cosmetic grade, and warranty upfront.
                The AI explains <em>why</em> each pick fits — not just specs, but what it means for your daily use.
              </p>
            </CardContent>
          </Card>
        </section>
      </main>

      <Footer />
    </div>
  );
}