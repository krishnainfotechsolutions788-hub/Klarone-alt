import { Metadata } from "next";
import { Header } from "@/components/header";
import { Footer } from "@/components/footer";
import { ProductCard } from "@/components/product-card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { getCatalog } from "@/lib/catalog";
import { CATALOG_COLLECTIONS } from "@klarone/shared";
import { ArrowRight } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";

interface CollectionPageProps {
  params: Promise<{ handle: string }>;
}

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: CollectionPageProps): Promise<Metadata> {
  const { handle } = await params;
  const collection = CATALOG_COLLECTIONS.find((c) => c.handle === handle);
  if (!collection) return { title: "Collection not found" };
  return {
    title: `${collection.title} — Klarone`,
    description: collection.description,
    alternates: { canonical: `/collections/${handle}` },
    openGraph: {
      title: `${collection.title} — Klarone`,
      description: collection.description,
      type: "website",
      url: `/collections/${handle}`,
    },
  };
}

export default async function CollectionPage({ params }: CollectionPageProps) {
  const { handle } = await params;
  const collection = CATALOG_COLLECTIONS.find((c) => c.handle === handle);
  if (!collection) notFound();

  const catalog = await getCatalog();

  let products = catalog.products.filter((p) => p.in_stock);
  if (collection.useCase) {
    products = products.filter((p) => p.use_case_tags.includes(collection.useCase!));
  } else if (collection.maxPricePaise) {
    products = products.filter((p) => p.min_price_paise <= collection.maxPricePaise!);
  }

  return (
    <div className="min-h-screen bg-cream-50">
      <Header />

      <main className="container mx-auto px-4 py-8">
        {/* Collection header */}
        <div className="mb-8">
          <Badge variant="lime" className="mb-2">{collection.title}</Badge>
          <h1 className="text-3xl md:text-4xl font-heading font-bold text-forest-950">{collection.title}</h1>
          <p className="mt-2 text-forest-600 max-w-2xl">{collection.description}</p>
          <p className="mt-4 text-sm text-forest-500">{products.length} {products.length === 1 ? "laptop" : "laptops"} available</p>
        </div>

        {/* Product grid */}
        {products.length === 0 ? (
          <div className="text-center py-16">
            <div className="text-6xl mb-4">📦</div>
            <h3 className="text-xl font-heading font-semibold text-forest-950">No laptops in this collection yet</h3>
            <p className="mt-2 text-forest-600">Check back soon or <Link href="/laptops" className="text-forest-700 underline hover:text-forest-950">browse all laptops</Link>.</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
            {products.map((product, index) => (
              <ProductCard key={product.handle} product={product} priority={index < 4} />
            ))}
          </div>
        )}

        {/* CTA to all laptops */}
        <div className="mt-12 text-center">
          <Link href="/laptops">
            <Button variant="outline" className="gap-2">
              View all laptops
              <ArrowRight className="h-4 w-4" />
            </Button>
          </Link>
        </div>
      </main>

      <Footer />
    </div>
  );
}