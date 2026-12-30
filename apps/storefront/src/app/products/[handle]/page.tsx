import { Metadata } from "next";
import { Header } from "@/components/header";
import { Footer } from "@/components/footer";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Accordion, AccordionItem, AccordionTrigger, AccordionContent } from "@/components/ui/accordion";
import { getProduct, getCatalog } from "@/lib/catalog";
import { formatInr, discountPercent, formatWeight, formatScreen, type CatalogSpecs, type UseCase } from "@klarone/shared";
import { notFound } from "next/navigation";
import Link from "next/link";
import { ProductCard } from "@/components/product-card";
import { ProductGallery } from "@/components/product-gallery";
import { CompareButton } from "@/components/compare-button";
import { ProductPurchaseActions } from "@/components/product-purchase-actions";
import { PincodeChecker } from "@/components/pincode-checker";
import { AiChatTrigger } from "@/components/ai/ai-chat-trigger";
import {
  Shield,
  Sparkles,
  Truck,
  RotateCcw,
  Battery,
  Calendar,
  Weight,
  Monitor,
  Cpu,
  HardDrive,
  MousePointer,
  Wifi,
  Volume2,
  Thermometer,
  CheckCircle,
  ArrowRight,
  type LucideIcon,
} from "lucide-react";

interface ProductPageProps {
  params: Promise<{ handle: string }>;
}

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: ProductPageProps): Promise<Metadata> {
  const { handle } = await params;
  try {
    const { product } = await getProduct(handle);
    const variant = product.variants.find((v) => v.in_stock) ?? product.variants[0];
    return {
      title: `${product.title} — ${product.brand} ${product.model} | Klarone`,
      description: product.search_summary,
      alternates: { canonical: `/products/${product.handle}` },
      openGraph: {
        title: `${product.title} — ${product.brand} ${product.model} | Klarone`,
        description: product.search_summary,
        type: "website",
        url: `/products/${product.handle}`,
        images: product.images.slice(0, 4),
      },
      other: {
        "product:price:amount": variant ? String(variant.price_paise / 100) : "0",
        "product:price:currency": "INR",
        "product:availability": variant?.in_stock ? "in stock" : "out of stock",
      },
    };
  } catch {
    return { title: "Product not found" };
  }
}

interface SpecItem {
  key: keyof CatalogSpecs | "ports";
  label: string;
  icon: LucideIcon;
  format?: (v: unknown) => string;
  isArray?: boolean;
}

const SPEC_GROUPS: { title: string; items: SpecItem[] }[] = [
  {
    title: "Performance",
    items: [
      { key: "cpu_brand", label: "Processor Brand", icon: Cpu, format: (v) => (v ? String(v).charAt(0).toUpperCase() + String(v).slice(1) : "") },
      { key: "cpu_family", label: "Processor Family", icon: Cpu },
      { key: "cpu_model", label: "Processor Model", icon: Cpu },
      { key: "ram_gb", label: "RAM", icon: HardDrive, format: (v) => `${v} GB` },
      { key: "ram_type", label: "RAM Type", icon: HardDrive },
      { key: "gpu_type", label: "Graphics Type", icon: Monitor, format: (v) => (v ? String(v).charAt(0).toUpperCase() + String(v).slice(1) : "") },
      { key: "gpu_model", label: "Graphics Model", icon: Monitor },
      { key: "vram_gb", label: "VRAM", icon: Monitor, format: (v) => (v ? `${v} GB` : "Shared") },
    ],
  },
  {
    title: "Storage & Display",
    items: [
      { key: "storage_gb", label: "Storage", icon: HardDrive, format: (v) => `${v} GB` },
      { key: "storage_type", label: "Storage Type", icon: HardDrive },
      { key: "screen_size_in", label: "Screen Size", icon: Monitor, format: (v) => formatScreen(v as number) },
      { key: "resolution", label: "Resolution", icon: Monitor },
      { key: "refresh_rate_hz", label: "Refresh Rate", icon: Monitor, format: (v) => (v ? `${v} Hz` : "60 Hz") },
    ],
  },
  {
    title: "Physical & OS",
    items: [
      { key: "weight_kg", label: "Weight", icon: Weight, format: (v) => formatWeight(v as number) },
      { key: "os", label: "Operating System", icon: MousePointer },
    ],
  },
  {
    title: "Connectivity",
    items: [
      { key: "ports", label: "Ports", icon: Wifi, isArray: true },
    ],
  },
];

const CHECKLIST_ICONS: Record<string, LucideIcon> = {
  "Power-on & boot": CheckCircle,
  "Display & dead pixels": Monitor,
  "Keyboard & trackpad": MousePointer,
  "Ports & charging": Wifi,
  "Wi-Fi & Bluetooth": Wifi,
  "Speakers & webcam": Volume2,
  "Battery health check": Battery,
  "Thermal & stress test": Thermometer,
};

export default async function ProductPage({ params }: ProductPageProps) {
  const { handle } = await params;
  let data: Awaited<ReturnType<typeof getProduct>>;
  try {
    data = await getProduct(handle);
  } catch {
    notFound();
  }
  const { product, grades } = data;
  const inStockVariants = product.variants.filter((v) => v.in_stock);
  const defaultVariant = inStockVariants[0] ?? product.variants[0];
  const discount = defaultVariant && defaultVariant.mrp_paise ? discountPercent(defaultVariant.price_paise, defaultVariant.mrp_paise) : 0;
  const gradeInfo = grades.find((g) => g.code === defaultVariant?.grade_code);
  const baseUrl = process.env.NEXT_PUBLIC_SITE_URL ?? "https://klarone.in";
  const productUrl = `${baseUrl}/products/${product.handle}`;
  const productJsonLd = {
    "@context": "https://schema.org",
    "@type": "Product",
    name: product.title,
    description: product.search_summary || product.description,
    image: product.images,
    sku: defaultVariant?.sku ?? product.handle,
    brand: { "@type": "Brand", name: product.brand },
    model: product.model,
    itemCondition: "https://schema.org/UsedCondition",
    offers: defaultVariant
      ? {
          "@type": "Offer",
          url: productUrl,
          priceCurrency: "INR",
          price: (defaultVariant.price_paise / 100).toFixed(2),
          availability: defaultVariant.in_stock
            ? "https://schema.org/InStock"
            : "https://schema.org/OutOfStock",
          seller: { "@type": "Organization", name: "Klarone" },
        }
      : undefined,
  };
  const breadcrumbJsonLd = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Home", item: baseUrl },
      { "@type": "ListItem", position: 2, name: "Laptops", item: `${baseUrl}/laptops` },
      {
        "@type": "ListItem",
        position: 3,
        name: product.title,
        item: productUrl,
      },
    ],
  };

  return (
    <div className="min-h-screen bg-cream-50">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(productJsonLd) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbJsonLd) }}
      />
      <Header />

      <main className="container mx-auto px-4 py-8">
        {/* Breadcrumb */}
        <nav className="mb-6 flex flex-wrap items-center gap-2 text-sm text-forest-500" aria-label="Breadcrumb">
          <Link href="/" className="hover:text-forest-900">Home</Link>
          <span>/</span>
          <Link href="/laptops" className="hover:text-forest-900">Laptops</Link>
          <span>/</span>
          {product.use_case_tags[0] && (
            <>
              <Link href={`/collections/${product.use_case_tags[0]}`} className="hover:text-forest-900 capitalize">
                {product.use_case_tags[0]}
              </Link>
              <span>/</span>
            </>
          )}
          <span className="text-forest-900 font-medium truncate max-w-[300px]">{product.title}</span>
        </nav>

        <div className="grid lg:grid-cols-2 gap-8">
          {/* Gallery */}
          <ProductGallery
            title={product.title}
            thumbnail={product.thumbnail}
            images={product.images}
            badges={product.badges}
            gradeCode={defaultVariant?.grade_code}
          />

          {/* Product info */}
          <div className="space-y-6">
            {/* Title & brand */}
            <div>
              <p className="text-sm font-medium text-forest-700 uppercase tracking-wide">{product.brand}</p>
              <h1 className="mt-1 text-2xl md:text-3xl font-heading font-bold text-forest-950">{product.title}</h1>
              {product.subtitle && <p className="mt-2 text-forest-600">{product.subtitle}</p>}
            </div>

            {/* Rating / trust badges */}
            <div className="flex flex-wrap items-center gap-3">
              {defaultVariant && (
                <>
                  <Badge variant={`grade${defaultVariant.grade_code}` as "gradeA" | "gradeB" | "gradeC"} className="text-sm">
                    Grade {defaultVariant.grade_code} — {gradeInfo?.label ?? ""}
                  </Badge>
                  <Badge variant="sage" className="text-sm">
                    <Battery className="h-3 w-3 mr-1" /> {defaultVariant.battery_health_pct}% Battery Health
                  </Badge>
                  <Badge variant="sage" className="text-sm">
                    <Calendar className="h-3 w-3 mr-1" /> {defaultVariant.warranty_months} Month Warranty
                  </Badge>
                </>
              )}
            </div>

            {/* Price */}
            <div className="flex flex-wrap items-baseline gap-4">
              {defaultVariant && (
                <>
                  <span className="text-3xl font-heading font-bold text-forest-950">{formatInr(defaultVariant.price_paise)}</span>
                  {defaultVariant.mrp_paise && defaultVariant.mrp_paise > defaultVariant.price_paise && (
                    <span className="text-xl line-through text-forest-500">{formatInr(defaultVariant.mrp_paise)}</span>
                  )}
                  {discount > 0 && (
                    <Badge variant="lime" className="text-base">
                      {discount}% off
                    </Badge>
                  )}
                </>
              )}
            </div>

            {/* In stock / out of stock */}
            <div className="flex items-center gap-3">
              {defaultVariant?.in_stock ? (
                <Badge variant="lime" className="text-sm">
                  In stock — ships within 1 business day
                </Badge>
              ) : (
                <Badge variant="destructive" className="text-sm">
                  Currently out of stock
                </Badge>
              )}
              <CompareButton product={product} />
            </div>

            {/* Buy actions */}
            <ProductPurchaseActions
              variantId={defaultVariant?.id ?? null}
              productId={product.id}
              productTitle={product.title}
              pricePaise={defaultVariant?.price_paise ?? 0}
              inStock={Boolean(defaultVariant?.in_stock)}
            />

            {/* Quick specs */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 p-4 rounded-xl bg-sage-50 border border-sage-200">
              <div className="text-center">
                <div className="text-lg font-heading font-bold text-forest-950">{product.specs.ram_gb} GB</div>
                <div className="text-xs text-forest-600">RAM</div>
              </div>
              <div className="text-center">
                <div className="text-lg font-heading font-bold text-forest-950">{product.specs.storage_gb} GB</div>
                <div className="text-xs text-forest-600">Storage</div>
              </div>
              <div className="text-center">
                <div className="text-lg font-heading font-bold text-forest-950">{formatScreen(product.specs.screen_size_in)}</div>
                <div className="text-xs text-forest-600">Screen</div>
              </div>
              <div className="text-center">
                <div className="text-lg font-heading font-bold text-forest-950">{formatWeight(product.specs.weight_kg)}</div>
                <div className="text-xs text-forest-600">Weight</div>
              </div>
            </div>

            {/* Use case tags */}
            {product.use_case_tags.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {product.use_case_tags.map((tag) => (
                  <Badge key={tag} variant="sage" className="capitalize">
                    {tag}
                  </Badge>
                ))}
              </div>
            )}

            {/* Trust indicators */}
            <div className="grid grid-cols-2 gap-4 pt-4 border-t border-border">
              <div className="flex items-center gap-3 p-3 rounded-lg bg-white border border-sage-200">
                <Shield className="h-6 w-6 text-lime-500 shrink-0" />
                <div>
                  <p className="font-medium text-forest-950">Honest Grade</p>
                  <p className="text-xs text-forest-600">Condition & battery % shown upfront</p>
                </div>
              </div>
              <div className="flex items-center gap-3 p-3 rounded-lg bg-white border border-sage-200">
                <Truck className="h-6 w-6 text-lime-500 shrink-0" />
                <div>
                  <p className="font-medium text-forest-950">Free Shipping</p>
                  <p className="text-xs text-forest-600">On orders above ₹15,000</p>
                </div>
              </div>
              <div className="flex items-center gap-3 p-3 rounded-lg bg-white border border-sage-200">
                <RotateCcw className="h-6 w-6 text-lime-500 shrink-0" />
                <div>
                  <p className="font-medium text-forest-950">Easy Returns</p>
                  <p className="text-xs text-forest-600">7-day no-questions policy</p>
                </div>
              </div>
              <div className="flex items-center gap-3 p-3 rounded-lg bg-white border border-sage-200">
                <Calendar className="h-6 w-6 text-lime-500 shrink-0" />
                <div>
                  <p className="font-medium text-forest-950">Warranty</p>
                  <p className="text-xs text-forest-600">Written card in every box</p>
                </div>
              </div>
            </div>

            {/* AI recommender entry point */}
            <div className="mt-4 rounded-xl border border-lime-400/70 bg-lime-300/20 p-4">
              <div className="flex items-start gap-3">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-forest-950 text-lime-400">
                  <Sparkles className="h-4 w-4" aria-hidden="true" />
                </div>
                <div className="min-w-0">
                  <p className="font-heading text-lg leading-tight text-forest-950">
                    Not sure if this fits how you&apos;ll use it?
                  </p>
                  <p className="mt-1 text-xs leading-relaxed text-forest-600">
                    Tell Klarone AI what you&apos;ll use it for and compare honest matches from
                    real stock.
                  </p>
                  <AiChatTrigger
                    entryPoint="pdp"
                    size="sm"
                    className="mt-3"
                    prefill={`I'm looking at the ${product.title}. Is it right for me?`}
                    pageContext={{
                      product_id: product.id,
                      handle: product.handle,
                      title: product.title,
                      price_paise: defaultVariant?.price_paise ?? null,
                    }}
                  >
                    Ask Klarone AI
                  </AiChatTrigger>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Description */}
        <section className="mt-12">
          <h2 className="text-2xl font-heading font-bold text-forest-950 mb-4">About this laptop</h2>
          <div className="prose prose-forest max-w-none">
            <p className="text-forest-700 whitespace-pre-line">{product.description}</p>
          </div>
        </section>

        {/* Specs with "what this means for you" */}
        <section className="mt-12">
          <h2 className="text-2xl font-heading font-bold text-forest-950 mb-6">Specifications & what they mean for you</h2>
          <div className="space-y-6">
            {SPEC_GROUPS.map((group) => (
              <Accordion key={group.title} type="single" className="border border-border rounded-xl overflow-hidden">
                <AccordionItem value={group.title}>
                  <AccordionTrigger>{group.title}</AccordionTrigger>
                  <AccordionContent>
                    <div className="grid sm:grid-cols-2 gap-4 p-4">
                      {group.items.map((item) => {
                        const specsRecord = product.specs as unknown as Record<string, unknown>;
                        const value = item.key === "ports" ? product.ports : specsRecord[item.key];
                        if (value === undefined || value === null || (Array.isArray(value) && value.length === 0)) return null;
                        const displayValue = item.format
                          ? item.format(value)
                          : Array.isArray(value)
                            ? value.join(", ")
                            : String(value);
                        const Icon = item.icon;
                        return (
                          <div key={item.key} className="flex items-start gap-3">
                            <Icon className="h-5 w-5 text-lime-500 shrink-0 mt-0.5" />
                            <div>
                              <p className="text-xs font-medium text-forest-500 uppercase tracking-wide">{item.label}</p>
                              <p className="text-forest-950">{displayValue}</p>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </AccordionContent>
                </AccordionItem>
              </Accordion>
            ))}
          </div>
        </section>

        {/* Testing checklist */}
        {product.testing_checklist.length > 0 && (
          <section className="mt-12">
            <h2 className="text-2xl font-heading font-bold text-forest-950 mb-4">8-Point Hardware Checklist</h2>
            <p className="text-forest-600 mb-4">Every Klarone laptop passes all these tests before it&apos;s listed.</p>
            <div className="grid sm:grid-cols-2 gap-3">
              {product.testing_checklist.map((check, idx) => {
                const Icon = CHECKLIST_ICONS[check.item] || CheckCircle;
                return (
                  <div key={idx} className="flex items-center gap-3 p-3 rounded-lg bg-white border border-sage-200">
                    <Icon className={`h-5 w-5 shrink-0 ${check.status === "Pass" ? "text-lime-500" : "text-destructive"}`} />
                    <div>
                      <p className="font-medium text-forest-950">{check.item}</p>
                      <p className="text-xs text-forest-600">{check.status === "Pass" ? "Passed" : "Failed"}</p>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* What's in the box */}
        <section className="mt-12">
          <h2 className="text-2xl font-heading font-bold text-forest-950 mb-4">What&apos;s in the box</h2>
          <ul className="grid sm:grid-cols-2 gap-3">
            {product.accessories_included.map((item, idx) => (
              <li key={idx} className="flex items-center gap-2 text-forest-700">
                <CheckCircle className="h-5 w-5 text-lime-500 shrink-0" />
                {item}
              </li>
            ))}
          </ul>
        </section>

        {/* Grade explanation */}
        {defaultVariant && gradeInfo && (
          <section className="mt-12">
            <h2 className="text-2xl font-heading font-bold text-forest-950 mb-4">What Grade {defaultVariant.grade_code} means</h2>
            <Card className="border-l-4 border-lime-400">
              <CardContent className="pt-6">
                <p className="text-forest-700">{gradeInfo.description}</p>
                <div className="mt-4 p-4 rounded-lg bg-sage-50">
                  <p className="font-medium text-forest-950 mb-2">This specific unit:</p>
                  <p className="text-forest-700">{defaultVariant.cosmetic_notes}</p>
                  <ul className="mt-3 space-y-1 text-sm text-forest-700">
                    <li>• Battery health: {defaultVariant.battery_health_pct}%</li>
                    <li>• Warranty: {defaultVariant.warranty_months} months</li>
                    <li>• Accessories: {defaultVariant.accessories_included.join(", ")}</li>
                  </ul>
                </div>
              </CardContent>
            </Card>
          </section>
        )}

        {/* Pincode serviceability + COD check */}
        <PincodeChecker orderValuePaise={defaultVariant?.price_paise ?? 0} />

        {/* Related products */}
        <section className="mt-16">
          <div className="flex items-center justify-between mb-6">
            <h2 className="text-2xl font-heading font-bold text-forest-950">You may also like</h2>
            <Link href="/laptops">
              <Button variant="ghost" size="sm" className="gap-1">
                View all
                <ArrowRight className="h-4 w-4" />
              </Button>
            </Link>
          </div>
          <RelatedProducts currentHandle={handle} useCaseTags={product.use_case_tags} />
        </section>
      </main>

      <Footer />
    </div>
  );
}

async function RelatedProducts({ currentHandle, useCaseTags }: { currentHandle: string; useCaseTags: string[] }) {
  const catalog = await getCatalog();
  const primaryUseCase = useCaseTags[0];
  const related = catalog.products
    .filter((p) => p.handle !== currentHandle && p.in_stock && (primaryUseCase ? p.use_case_tags.includes(primaryUseCase as UseCase) : true))
    .slice(0, 4);

  if (related.length === 0) return null;

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
      {related.map((product, index) => (
        <ProductCard key={product.handle} product={product} priority={index < 2} />
      ))}
    </div>
  );
}