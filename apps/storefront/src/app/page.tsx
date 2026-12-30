import { Metadata } from "next";
import { Header } from "@/components/header";
import { Footer } from "@/components/footer";
import { ProductCard } from "@/components/product-card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { getCatalog } from "@/lib/catalog";
import { AI_DISCLAIMER } from "@klarone/shared";
import { AiChatTrigger } from "@/components/ai/ai-chat-trigger";
import { ArrowRight, Shield, Truck, RotateCcw, Sparkles } from "lucide-react";
import Link from "next/link";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Klarone — Refurbished laptops, chosen for how you'll use them",
  description:
    "India-first refurbished laptops for college, gaming, office, coding, and creative work. Honest condition, real stock, plain-language help.",
  alternates: { canonical: "/" },
  openGraph: {
    title: "Klarone — Refurbished laptops, chosen for how you'll use them",
    description:
      "India-first refurbished laptops for college, gaming, office, coding, and creative work. Honest condition, real stock, plain-language help.",
    type: "website",
    url: "/",
  },
};

const useCases = [
  {
    handle: "gaming",
    title: "Gaming",
    tagline: "Dedicated graphics for smooth play",
    description: "Refurbished gaming laptops with dedicated GPUs, tested cooling, and honest battery numbers.",
    icon: "🎮",
  },
  {
    handle: "student",
    title: "Student / College",
    tagline: "Reliable for classes & long library days",
    description: "Light-on-the-pocket laptops for college work, online classes, and everyday browsing.",
    icon: "🎓",
  },
  {
    handle: "business",
    title: "Business / Office",
    tagline: "Comfortable keyboards for work",
    description: "Business-class laptops built for spreadsheets, email, video calls, and everyday office work.",
    icon: "💼",
  },
  {
    handle: "creator",
    title: "Creator",
    tagline: "More memory & graphics for editing",
    description: "Laptops for photo/video editing, design, and coding with clear specs in plain language.",
    icon: "🎨",
  },
  {
    handle: "lightweight",
    title: "Lightweight",
    tagline: "Easy to carry every day",
    description: "Refurbished laptops under ~1.6 kg for people who carry their machine daily.",
    icon: "🪶",
  },
];

const trustItems = [
  { icon: Shield, title: "Honest grades", desc: "A/B/C with battery % & cosmetic notes shown upfront" },
  { icon: Truck, title: "Free shipping", desc: "Across India on all orders above ₹15,000" },
  { icon: RotateCcw, title: "Easy returns", desc: "7-day no-questions return policy" },
  { icon: Sparkles, title: "Written warranty", desc: "3–6 months depending on grade" },
];

const processSteps = [
  { number: "01", title: "Sourced", desc: "Ex-corporate & enterprise lease returns only" },
  { number: "02", title: "Tested", desc: "8-point hardware checklist (screen, keyboard, ports, thermals, battery, Wi-Fi, webcam, speakers)" },
  { number: "03", title: "Graded", desc: "A/B/C based on cosmetic condition & battery health" },
  { number: "04", title: "Refurbished", desc: "Cleaned, thermal paste replaced, OS reinstalled, drivers updated" },
  { number: "05", title: "Warrantied", desc: "Written warranty card in every box" },
  { number: "06", title: "Shipped", desc: "Secure packaging, insured transit, tracking provided" },
];

export default async function HomePage() {
  const catalog = await getCatalog();
  const featuredProducts = catalog.products
    .filter((p) => p.in_stock)
    .sort((a, b) => (b.badges.includes("bestseller") ? 1 : 0) - (a.badges.includes("bestseller") ? 1 : 0))
    .slice(0, 4);

  return (
    <div className="min-h-screen bg-cream-50">
      <Header />

      <main>
        {/* Hero */}
        <section className="relative overflow-hidden bg-forest-950 text-cream-50 py-20 md:py-32">
          <div className="container mx-auto px-4">
            <div className="max-w-3xl">
              <Badge variant="lime" className="mb-4 text-sm">
                🇮🇳 India&apos;s most honest refurbished laptop store
              </Badge>
              <h1 className="text-4xl md:text-5xl lg:text-6xl font-heading font-bold leading-tight text-balance">
                Good laptops. Honest prices. <br />
                <span className="text-lime-400">Chosen for how you&apos;ll use them.</span>
              </h1>
              <p className="mt-6 text-lg md:text-xl text-sage-200 max-w-2xl">
                Every Klarone laptop is tested on an 8-point checklist, graded A/B/C with battery health shown upfront,
                and backed by a written warranty. No fake reviews, no hidden fees.
              </p>
              <div className="mt-8 flex flex-wrap items-center gap-4">
                <Link href="/laptops">
                  <Button size="lg" variant="lime" className="gap-2">
                    Browse laptops
                    <ArrowRight className="h-5 w-5" />
                  </Button>
                </Link>
                <Link href="/recommend">
                  <Button size="lg" variant="outline" className="bg-transparent border-sage-300 text-sage-100 hover:bg-sage-300/10">
                    Not sure? Try AI Recommend
                  </Button>
                </Link>
              </div>
            </div>
          </div>
          {/* Decorative background element */}
          <div className="absolute inset-0 -z-10 opacity-5" aria-hidden="true">
            <svg viewBox="0 0 1200 600" fill="none" className="w-full h-full">
              <defs>
                <linearGradient id="heroGrad" x1="0" y1="0" x2="1200" y2="600">
                  <stop offset="0%" stopColor="#C6F16D" stopOpacity="0.15" />
                  <stop offset="100%" stopColor="#0B2A1B" stopOpacity="0" />
                </linearGradient>
              </defs>
              <rect width="1200" height="600" fill="url(#heroGrad)" />
            </svg>
          </div>
        </section>

        {/* Trust bar */}
        <section className="py-12 bg-forest-800 text-cream-50">
          <div className="container mx-auto px-4">
            <div className="grid grid-cols-2 md:grid-cols-4 gap-8">
              {trustItems.map((item) => (
                <div key={item.title} className="flex flex-col items-center text-center gap-3">
                  <div className="flex h-12 w-12 items-center justify-center rounded-full bg-forest-950/50">
                    <item.icon className="h-6 w-6 text-lime-400" />
                  </div>
                  <p className="font-heading font-semibold">{item.title}</p>
                  <p className="text-sm text-sage-300">{item.desc}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Use case entry */}
        <section className="py-16 md:py-24">
          <div className="container mx-auto px-4">
            <div className="text-center max-w-2xl mx-auto mb-12">
              <h2 className="text-3xl md:text-4xl font-heading font-bold text-forest-950">
                What are you looking for?
              </h2>
              <p className="mt-4 text-forest-600">
                Pick the use case that matches how you&apos;ll use your laptop. We&apos;ll show you the right models.
              </p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-4">
              {useCases.map((uc) => (
                <Link
                  key={uc.handle}
                  href={`/collections/${uc.handle}`}
                  className="group relative p-6 rounded-2xl border border-sage-200 bg-white hover:border-lime-400 hover:shadow-[var(--shadow-card-hover)] transition-all duration-200"
                >
                  <div className="text-4xl mb-3">{uc.icon}</div>
                  <h3 className="font-heading font-semibold text-forest-950 group-hover:text-forest-950">{uc.title}</h3>
                  <p className="mt-1 text-sm text-forest-600">{uc.tagline}</p>
                  <p className="mt-3 text-xs text-forest-500 line-clamp-2">{uc.description}</p>
                  <div className="mt-4 flex items-center gap-1 text-forest-700 font-medium text-sm group-hover:gap-2 transition-gap">
                    <span>Explore</span>
                    <ArrowRight className="h-4 w-4" />
                  </div>
                </Link>
              ))}
            </div>
          </div>
        </section>

        {/* Featured products */}
        <section className="py-16 md:py-24 bg-sage-50">
          <div className="container mx-auto px-4">
            <div className="flex items-center justify-between mb-8">
              <div>
                <h2 className="text-3xl md:text-4xl font-heading font-bold text-forest-950">Featured this week</h2>
                <p className="mt-2 text-forest-600">Our best-selling models, back in stock and ready to ship.</p>
              </div>
              <Link href="/laptops">
                <Button variant="ghost" className="gap-2">
                  View all
                  <ArrowRight className="h-4 w-4" />
                </Button>
              </Link>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
              {featuredProducts.map((product, index) => (
                <ProductCard key={product.handle} product={product} priority={index < 2} />
              ))}
            </div>
          </div>
        </section>

        {/* Why refurbished */}
        <section className="py-16 md:py-24">
          <div className="container mx-auto px-4">
            <div className="grid lg:grid-cols-2 gap-12 items-start">
              <div>
                <h2 className="text-3xl md:text-4xl font-heading font-bold text-forest-950">
                  Why buy refurbished from Klarone?
                </h2>
                <p className="mt-4 text-lg text-forest-600">
                  A refurbished laptop isn&apos;t &quot;used&quot; — it&apos;s a corporate-grade machine that&apos;s been professionally restored.
                  Here&apos;s what makes ours different:
                </p>
                <ul className="mt-8 space-y-4">
                  {[
                    "Every unit passes an 8-point hardware test — not just a visual check.",
                    "Battery health percentage is measured and shown on the product page.",
                    "Cosmetic condition is graded A/B/C with photos of actual wear areas.",
                    "Written warranty card in the box — 3 to 6 months depending on grade.",
                    "Free shipping across India on orders above ₹15,000.",
                    "7-day return policy if it's not right for you.",
                  ].map((item) => (
                    <li key={item} className="flex gap-3">
                      <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-lime-400 text-forest-950">
                        <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M5 13l4 4L19 7" />
                        </svg>
                      </div>
                      <span className="text-forest-700">{item}</span>
                    </li>
                  ))}
                </ul>
              </div>
              <div className="relative">
                <div className="aspect-square rounded-2xl bg-forest-950 p-8 flex items-center justify-center">
                  <div className="text-center text-cream-50">
                    <div className="text-6xl font-heading font-bold text-lime-400">8</div>
                    <div className="text-lg text-sage-300 mt-2">Point Hardware Checklist</div>
                    <ul className="mt-6 text-left space-y-2 text-sm text-sage-200">
                      {[
                        "Power-on & boot",
                        "Display & dead pixels",
                        "Keyboard & trackpad",
                        "Ports & charging",
                        "Wi-Fi & Bluetooth",
                        "Speakers & webcam",
                        "Battery health check",
                        "Thermal & stress test",
                      ].map((item) => (
                        <li key={item} className="flex items-center gap-2">
                          <span className="text-lime-400">✓</span>
                          {item}
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Refurb process timeline */}
        <section className="py-16 md:py-24 bg-sage-50">
          <div className="container mx-auto px-4">
            <div className="text-center max-w-2xl mx-auto mb-12">
              <h2 className="text-3xl md:text-4xl font-heading font-bold text-forest-950">Our refurbishment process</h2>
              <p className="mt-4 text-forest-600">Six steps from corporate lease return to your desk.</p>
            </div>
            <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-6">
              {processSteps.map((step) => (
                <Card key={step.number} className="relative overflow-hidden">
                  <CardContent className="p-6">
                    <div className="flex items-center gap-3 mb-4">
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-lime-400 text-forest-950 font-heading font-bold text-lg">
                        {step.number}
                      </div>
                      <h3 className="font-heading font-semibold text-forest-950">{step.title}</h3>
                    </div>
                    <p className="text-forest-600">{step.desc}</p>
                  </CardContent>
                </Card>
              ))}
            </div>
          </div>
        </section>

        {/* Honest value explainer */}
        <section className="py-16 md:py-24">
          <div className="container mx-auto px-4">
            <div className="max-w-3xl mx-auto text-center">
              <h2 className="text-3xl md:text-4xl font-heading font-bold text-forest-950">What you&apos;re actually paying for</h2>
              <p className="mt-4 text-lg text-forest-600">
                A new mid-range laptop costs ₹50,000–70,000. A 2-year-old business laptop with better build,
                better keyboard, and better ports costs ₹25,000–35,000 from us. The difference isn&apos;t performance —
                it&apos;s depreciation. We think that&apos;s a smart trade.
              </p>
              <div className="mt-8 grid md:grid-cols-3 gap-4 text-center">
                <div className="p-4 rounded-xl bg-forest-950 text-cream-50">
                  <div className="text-3xl font-heading font-bold text-lime-400">₹28,999</div>
                  <div className="text-sm text-sage-300">Dell Latitude 5420 (Grade B)</div>
                  <div className="text-xs text-sage-400 mt-1">i5-1145G7 · 16 GB · 512 GB SSD</div>
                </div>
                <div className="p-4 rounded-xl bg-sage-100 text-forest-950">
                  <div className="text-3xl font-heading font-bold">₹72,990</div>
                  <div className="text-sm text-forest-600">Same model new (MRP)</div>
                  <div className="text-xs text-forest-500 mt-1">i5-1145G7 · 16 GB · 512 GB SSD</div>
                </div>
                <div className="p-4 rounded-xl bg-lime-400 text-forest-950">
                  <div className="text-3xl font-heading font-bold">60% off</div>
                  <div className="text-sm">Same specs, honest condition</div>
                  <div className="text-xs mt-1">6-month warranty included</div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* FAQ */}
        <section className="py-16 md:py-24 bg-sage-50">
          <div className="container mx-auto px-4">
            <div className="text-center max-w-2xl mx-auto mb-12">
              <h2 className="text-3xl md:text-4xl font-heading font-bold text-forest-950">Common questions</h2>
            </div>
            <dl className="max-w-3xl mx-auto space-y-4">
              {[
                ["What does 'Grade B' actually mean?", "Light scratches or scuffs on the lid or base that don't affect the screen. Keyboard, trackpad, and all ports work perfectly. Battery health is at least 80%. Comes with a 6-month warranty."],
                ["Is the battery replaceable?", "Most business laptops (Latitude, ThinkPad, EliteBook, ProBook) have user-replaceable batteries. We note this on each product page. For ultrabooks with glued batteries, we only sell Grade A (88%+ health)."],
                ["What's in the box?", "The laptop, a compatible charger (OEM or high-quality third-party), and a printed warranty card with the grade, battery %, and serial reference. No bloatware — clean Windows 11 Pro install."],
                ["Can I return it?", "Yes. 7 days from delivery, no questions asked. Laptop must be in the same condition. We'll arrange pickup. Refund to original payment method within 5 business days."],
                ["Do you ship to my pincode?", "We ship across India via Shiprocket (Delhivery, Blue Dart, Ecom Express). Enter your pincode on any product page to check delivery days and COD availability."],
              ].map(([q, a]) => (
                <div key={q} className="border border-sage-200 rounded-xl bg-white p-6">
                  <dt className="font-heading font-semibold text-forest-950">{q}</dt>
                  <dd className="mt-3 text-forest-600">{a}</dd>
                </div>
              ))}
            </dl>
          </div>
        </section>

        {/* AI band */}
        <section className="relative overflow-hidden py-16 md:py-24 bg-forest-950 text-cream-50">
          <div className="container mx-auto px-4 text-center">
            <Badge variant="lime" className="mb-4 gap-1.5">
              <Sparkles className="h-3 w-3" aria-hidden="true" />
              AI laptop matchmaker
            </Badge>
            <h2 className="text-3xl md:text-4xl font-heading font-bold mb-4">
              Not sure which laptop fits you?
            </h2>
            <p className="text-lg text-sage-200 max-w-2xl mx-auto mb-8">
              Tell us what you&apos;ll mostly use it for and your budget. Klarone AI asks 1–2
              plain-language questions, then shows the best in-stock matches with honest reasons —
              no spec knowledge needed.
            </p>
            <div className="flex flex-wrap items-center justify-center gap-3">
              <AiChatTrigger entryPoint="home" variant="lime" size="lg" className="gap-2">
                Ask Klarone AI
                <ArrowRight className="h-5 w-5" aria-hidden="true" />
              </AiChatTrigger>
              <Link href="/recommend">
                <Button
                  variant="outline"
                  size="lg"
                  className="bg-transparent border-sage-300 text-sage-100 hover:bg-sage-300/10 hover:text-cream-50"
                >
                  Open full page
                </Button>
              </Link>
            </div>
            <div className="mt-6 flex flex-wrap justify-center gap-2">
              {["Laptop for college", "Gaming laptop under ₹50,000", "Lightweight for daily travel"].map(
                (prompt) => (
                  <AiChatTrigger
                    key={prompt}
                    entryPoint="home"
                    prefill={prompt}
                    variant="ghost"
                    size="sm"
                    className="rounded-full border border-sage-300/40 px-3 text-xs text-sage-100 hover:bg-sage-300/10 hover:text-cream-50 sm:text-sm"
                  >
                    {prompt}
                  </AiChatTrigger>
                )
              )}
            </div>
            <p className="mx-auto mt-5 max-w-xl text-xs text-sage-300/80">{AI_DISCLAIMER}</p>
          </div>
        </section>
      </main>

      <Footer />
    </div>
  );
}