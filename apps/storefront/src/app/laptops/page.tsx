import { Metadata } from "next";
import { Header } from "@/components/header";
import { Footer } from "@/components/footer";
import { ProductCard } from "@/components/product-card";
import { CatalogFilterSidebar, CatalogSortSelect } from "@/components/catalog-filters";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import { Sheet, SheetContent, SheetTrigger, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { getCatalog } from "@/lib/catalog";
import { filterCatalog, parseCatalogFilters } from "@klarone/shared";
import { ChevronLeft, ChevronRight, Filter } from "lucide-react";
import Link from "next/link";

type LaptopsSearchParams = Record<string, string | string[] | undefined>;

interface LaptopsPageProps {
  searchParams: Promise<LaptopsSearchParams>;
}

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "All Laptops — Klarone",
  description:
    "Browse all refurbished laptops. Filter by use case, brand, grade, price, specs, and more.",
  alternates: { canonical: "/laptops" },
  openGraph: {
    title: "All Laptops — Klarone",
    description:
      "Browse all refurbished laptops. Filter by use case, brand, grade, price, specs, and more.",
    type: "website",
    url: "/laptops",
  },
};

function hrefWith(
  params: LaptopsSearchParams,
  overrides: Record<string, string | undefined> = {}
): string {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries({ ...params, ...overrides })) {
    if (Array.isArray(value)) {
      for (const item of value) query.append(key, item);
    } else if (value !== undefined && value !== "") {
      query.set(key, value);
    }
  }
  const serialized = query.toString();
  return serialized ? `/laptops?${serialized}` : "/laptops";
}

export default async function LaptopsPage({ searchParams }: LaptopsPageProps) {
  const params = await searchParams;
  const catalog = await getCatalog();
  const filters = parseCatalogFilters(params);
  const result = filterCatalog(catalog.products, filters);

  const page = result.page;
  const totalPages = result.page_count;
  const total = result.total;
  const pageSize = result.page_size;

  const activeFilterCount = [
    filters.use_case?.length,
    filters.brand?.length,
    filters.grade?.length,
    filters.price_min,
    filters.price_max,
    filters.ram_gb?.length,
    filters.storage_gb?.length,
    filters.cpu_brand?.length,
    filters.gpu_type,
    filters.battery_min,
    filters.warranty_min,
    filters.screen_min ?? filters.screen_max,
    filters.weight_max,
    filters.in_stock_only || undefined,
  ].filter(Boolean).length;

  const pageNumbers = Array.from({ length: Math.min(totalPages, 5) }, (_, index) => {
    if (totalPages <= 5) return index + 1;
    if (page <= 3) return index + 1;
    if (page >= totalPages - 2) return totalPages - 4 + index;
    return page - 2 + index;
  });

  return (
    <div className="min-h-screen bg-cream-50">
      <Header />

      <main className="container mx-auto px-4 py-8">
        <div className="mb-8">
          <h1 className="text-3xl md:text-4xl font-heading font-bold text-forest-950">All Laptops</h1>
          <p className="mt-2 text-forest-600">
            {total} {total === 1 ? "laptop" : "laptops"} found
            {activeFilterCount > 0 && (
              <span className="text-forest-700 ml-2">
                ({activeFilterCount} filter{activeFilterCount > 1 ? "s" : ""} applied)
              </span>
            )}
          </p>
        </div>

        <div className="flex flex-col lg:flex-row gap-8">
          <aside className="lg:w-72 flex-shrink-0">
            <Sheet>
              <SheetTrigger asChild>
                <Button variant="outline" className="w-full lg:hidden gap-2" data-slot="filter-trigger">
                  <Filter className="h-4 w-4" />
                  Filters
                  {activeFilterCount > 0 && (
                    <Badge variant="lime" className="text-xs">{activeFilterCount}</Badge>
                  )}
                </Button>
              </SheetTrigger>
              <SheetContent className="p-0 max-w-sm">
                <SheetHeader>
                  <SheetTitle>Filters</SheetTitle>
                </SheetHeader>
                <div className="p-6 overflow-y-auto max-h-[calc(100vh-200px)]">
                  <CatalogFilterSidebar facets={result.facets} activeFilterCount={activeFilterCount} />
                </div>
              </SheetContent>
            </Sheet>

            <div className="hidden lg:block">
              <CatalogFilterSidebar facets={result.facets} activeFilterCount={activeFilterCount} />
            </div>
          </aside>

          <div className="flex-1 min-w-0">
            <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
              <div className="flex items-center gap-2">
                <Label htmlFor="sort" className="text-sm font-medium text-forest-700">Sort by:</Label>
                <CatalogSortSelect value={filters.sort ?? "featured"} />
              </div>
              <div className="flex items-center gap-2 text-sm text-forest-600">
                Showing {total === 0 ? 0 : (page - 1) * pageSize + 1}–{Math.min(page * pageSize, total)} of {total}
              </div>
            </div>

            {result.products.length === 0 ? (
              <div className="text-center py-16">
                <div className="text-6xl mb-4">🔍</div>
                <h3 className="text-xl font-heading font-semibold text-forest-950">No laptops found</h3>
                <p className="mt-2 text-forest-600">
                  Try adjusting your filters or{" "}
                  <Link href="/laptops" className="text-forest-900 underline hover:text-forest-700">
                    clear all filters
                  </Link>
                  .
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
                {result.products.map((product, index) => (
                  <ProductCard key={product.handle} product={product} priority={index < 4} />
                ))}
              </div>
            )}

            {totalPages > 1 && (
              <nav className="mt-8 flex items-center justify-center gap-2" aria-label="Pagination">
                {page > 1 ? (
                  <Button variant="outline" size="sm" asChild>
                    <Link href={hrefWith(params, { page: String(page - 1) })} aria-label="Previous page">
                      <ChevronLeft className="h-4 w-4" />
                    </Link>
                  </Button>
                ) : (
                  <Button variant="outline" size="sm" disabled aria-label="Previous page">
                    <ChevronLeft className="h-4 w-4" />
                  </Button>
                )}
                {pageNumbers.map((pageNum) => (
                  <Button
                    key={pageNum}
                    variant={page === pageNum ? "default" : "outline"}
                    size="sm"
                    asChild
                  >
                    <Link href={hrefWith(params, { page: String(pageNum) })}>{pageNum}</Link>
                  </Button>
                ))}
                {page < totalPages ? (
                  <Button variant="outline" size="sm" asChild>
                    <Link href={hrefWith(params, { page: String(page + 1) })} aria-label="Next page">
                      <ChevronRight className="h-4 w-4" />
                    </Link>
                  </Button>
                ) : (
                  <Button variant="outline" size="sm" disabled aria-label="Next page">
                    <ChevronRight className="h-4 w-4" />
                  </Button>
                )}
              </nav>
            )}
          </div>
        </div>
      </main>

      <Footer />
    </div>
  );
}
