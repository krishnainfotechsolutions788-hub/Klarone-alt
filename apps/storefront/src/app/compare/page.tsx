"use client";
import { useState, useEffect } from "react";
import { Header } from "@/components/header";
import { Footer } from "@/components/footer";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { formatInr, discountPercent, formatWeight, formatScreen, type CatalogSpecs, type CatalogVariant } from "@klarone/shared";
import Image from "next/image";
import { X, ChevronLeft, ChevronRight, Scale, CheckCircle, Battery, Calendar } from "lucide-react";
import Link from "next/link";

const MAX_COMPARE = 3;
const STORAGE_KEY = "klarone_compare";

type CompareProduct = {
  handle: string;
  title: string;
  brand: string;
  model: string;
  subtitle: string;
  thumbnail: string;
  images: string[];
  specs: CatalogSpecs;
  variants: CatalogVariant[];
  use_case_tags: string[];
  badges: string[];
  min_price_paise: number;
  mrp_paise: number | null;
  in_stock: boolean;
};

export default function ComparePage() {
  const [products, setProducts] = useState<CompareProduct[]>([]);

  useEffect(() => {
    try {
      const stored = localStorage.getItem(STORAGE_KEY);
      if (stored) {
        const parsed = JSON.parse(stored);
        // eslint-disable-next-line react-hooks/set-state-in-effect
        if (Array.isArray(parsed)) setProducts(parsed.slice(0, MAX_COMPARE));
      }
    } catch {}
  }, []);

  const saveProducts = (newProducts: CompareProduct[]) => {
    setProducts(newProducts);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(newProducts));
    } catch {}
  };

  const removeProduct = (handle: string) => {
    saveProducts(products.filter((p) => p.handle !== handle));
  };

  const clearAll = () => saveProducts([]);

  const getBestVariant = (product: CompareProduct) => {
    const inStock = product.variants.filter((v) => v.in_stock);
    const source = inStock.length > 0 ? inStock : product.variants;
    return source.reduce((best, v) => (v.price_paise < best.price_paise ? v : best), source[0]) ?? null;
  };

  const SPEC_ROWS: { key: keyof CatalogSpecs; label: string; format?: (v: unknown) => string }[] = [
    { key: "cpu_brand", label: "Processor Brand", format: (v) => String(v).charAt(0).toUpperCase() + String(v).slice(1) },
    { key: "cpu_family", label: "Processor Family" },
    { key: "cpu_model", label: "Processor Model" },
    { key: "ram_gb", label: "RAM", format: (v) => `${v} GB` },
    { key: "ram_type", label: "RAM Type" },
    { key: "storage_gb", label: "Storage", format: (v) => { const n = Number(v); return `${n >= 1024 ? n / 1024 + " TB" : n + " GB"}`; } },
    { key: "storage_type", label: "Storage Type" },
    { key: "gpu_type", label: "Graphics", format: (v) => String(v).charAt(0).toUpperCase() + String(v).slice(1) },
    { key: "gpu_model", label: "GPU Model" },
    { key: "screen_size_in", label: "Screen", format: (v) => formatScreen(v as number) },
    { key: "resolution", label: "Resolution" },
    { key: "refresh_rate_hz", label: "Refresh Rate", format: (v) => (v ? `${v} Hz` : "60 Hz") },
    { key: "weight_kg", label: "Weight", format: (v) => formatWeight(v as number) },
    { key: "os", label: "OS" },
  ];

  if (products.length === 0) {
    return (
      <div className="min-h-screen bg-cream-50">
        <Header />
        <main className="container mx-auto px-4 py-16 text-center">
          <Scale className="h-16 w-16 mx-auto text-sage-300 mb-4" />
          <h1 className="text-3xl font-heading font-bold text-forest-950 mb-2">Nothing to compare yet</h1>
          <p className="text-forest-600 mb-6 max-w-md mx-auto">
            Add up to 3 laptops from product pages to compare specs, prices, and grades side by side.
          </p>
          <Link href="/laptops">
            <Button size="lg" className="gap-2">
              Browse laptops
              <ChevronRight className="h-4 w-4" />
            </Button>
          </Link>
        </main>
        <Footer />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-cream-50">
      <Header />

      <main className="container mx-auto px-4 py-8">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-8">
          <div>
            <h1 className="text-3xl font-heading font-bold text-forest-950">Compare Laptops</h1>
            <p className="mt-1 text-forest-600">{products.length}/{MAX_COMPARE} selected</p>
          </div>
          <div className="flex items-center gap-2">
            {products.length > 0 && (
              <Button variant="ghost" size="sm" onClick={clearAll}>
                <X className="h-4 w-4 mr-1" />
                Clear all
              </Button>
            )}
            <Link href="/laptops">
              <Button variant="outline" className="gap-1">
                <ChevronLeft className="h-4 w-4" />
                Add more
              </Button>
            </Link>
          </div>
        </div>

        {/* Product cards row */}
        <div className="overflow-x-auto pb-4 mb-8">
          <div className="flex gap-4 min-w-max">
            {products.map((product) => (
              <Card key={product.handle} className="w-72 flex-shrink-0 relative">
                <button
                  onClick={() => removeProduct(product.handle)}
                  className="absolute top-2 right-2 p-1 rounded-full hover:bg-muted text-forest-500 hover:text-forest-900 transition-colors"
                  aria-label="Remove from comparison"
                >
                  <X className="h-4 w-4" />
                </button>
                <CardContent className="p-4">
                  <div className="relative aspect-[4/3] bg-sage-100 rounded-xl overflow-hidden mb-3">
                    {product.thumbnail && (
                      <Image src={product.thumbnail} alt={product.title} fill className="object-cover" sizes="288px" />
                    )}
                    {product.badges.length > 0 && (
                      <div className="absolute top-2 left-2 flex flex-col gap-1">
                        {product.badges.slice(0, 1).map((badge) => (
                          <Badge key={badge} variant={badge === "bestseller" ? "bestseller" : "lime"} className="text-xs">
                            {badge === "bestseller" ? "Best Seller" : badge}
                          </Badge>
                        ))}
                      </div>
                    )}
                    {getBestVariant(product) && (
                      <div className="absolute top-2 right-2">
                        <Badge variant={`grade${getBestVariant(product)!.grade_code}` as "gradeA" | "gradeB" | "gradeC"} className="text-xs">
                          Grade {getBestVariant(product)!.grade_code}
                        </Badge>
                      </div>
                    )}
                  </div>
                  <p className="text-xs font-medium text-forest-700 uppercase tracking-wide">{product.brand}</p>
                  <h3 className="font-heading font-semibold text-forest-950 line-clamp-1">{product.title}</h3>
                  <p className="text-sm text-forest-600 line-clamp-1">{product.subtitle}</p>
                  <div className="mt-2 flex items-baseline gap-2">
                    <span className="text-lg font-heading font-bold text-forest-950">{formatInr(product.min_price_paise)}</span>
                    {product.mrp_paise && product.mrp_paise > product.min_price_paise && (
                      <span className="text-sm line-through text-forest-500">{formatInr(product.mrp_paise)}</span>
                    )}
                  </div>
                  <Link href={`/products/${product.handle}`} className="mt-3 block text-center">
                    <Button variant="outline" size="sm" className="w-full">
                      View details
                    </Button>
                  </Link>
                </CardContent>
              </Card>
            ))}

            {/* Add slot */}
            {products.length < MAX_COMPARE && (
              <Link href="/laptops" className="w-72 flex-shrink-0">
                <Card className="border-dashed border-sage-300 h-full">
                  <CardContent className="flex h-full items-center justify-center p-4">
                    <div className="text-center text-forest-500">
                      <ChevronRight className="h-12 w-12 mx-auto text-sage-300 mb-2" />
                      <p className="font-medium">Add another laptop</p>
                      <p className="text-sm">Browse and click &quot;Add to compare&quot;</p>
                    </div>
                  </CardContent>
                </Card>
              </Link>
            )}
          </div>
        </div>

        {/* Specs comparison table */}
        <div className="space-y-6">
          {/* Price & Grade row */}
          <Card>
            <CardHeader>
              <CardTitle>Price & Condition</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="overflow-x-auto">
                <table className="w-full">
                  <thead>
                    <tr className="text-left text-sm font-medium text-forest-500">
                      <th className="w-48 pb-2"></th>
                      {products.map((p) => (
                        <th key={p.handle} className="pb-2 px-2">
                          <Link href={`/products/${p.handle}`} className="font-medium text-forest-900 hover:underline">
                            {p.title}
                          </Link>
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    <tr>
                      <td className="py-3 font-medium text-forest-700">Selling Price</td>
                      {products.map((p) => (
                        <td key={p.handle} className="py-3 px-2">
                          <span className="text-lg font-heading font-bold text-forest-950">{formatInr(p.min_price_paise)}</span>
                        </td>
                      ))}
                    </tr>
                    <tr>
                      <td className="py-3 font-medium text-forest-700">MRP</td>
                      {products.map((p) => (
                        <td key={p.handle} className="py-3 px-2">
                          {p.mrp_paise ? (
                            <>
                              <span className="line-through text-forest-500">{formatInr(p.mrp_paise)}</span>
                              {discountPercent(p.min_price_paise, p.mrp_paise) > 0 && (
                                <Badge variant="lime" className="ml-1 text-xs">
                                  {discountPercent(p.min_price_paise, p.mrp_paise)}% off
                                </Badge>
                              )}
                            </>
                          ) : (
                            <span className="text-forest-500">—</span>
                          )}
                        </td>
                      ))}
                    </tr>
                    <tr>
                      <td className="py-3 font-medium text-forest-700">Condition Grade</td>
                      {products.map((p) => {
                        const v = getBestVariant(p);
                        return (
                          <td key={p.handle} className="py-3 px-2">
                            {v && (
                              <Badge variant={`grade${v.grade_code}` as "gradeA" | "gradeB" | "gradeC"}>
                                Grade {v.grade_code}
                              </Badge>
                            )}
                          </td>
                        );
                      })}
                    </tr>
                    <tr>
                      <td className="py-3 font-medium text-forest-700">Battery Health</td>
                      {products.map((p) => {
                        const v = getBestVariant(p);
                        return (
                          <td key={p.handle} className="py-3 px-2">
                            {v && <Badge variant="sage"><Battery className="h-3 w-3 mr-1" /> {v.battery_health_pct}%</Badge>}
                          </td>
                        );
                      })}
                    </tr>
                    <tr>
                      <td className="py-3 font-medium text-forest-700">Warranty</td>
                      {products.map((p) => {
                        const v = getBestVariant(p);
                        return (
                          <td key={p.handle} className="py-3 px-2">
                            {v && <Badge variant="sage"><Calendar className="h-3 w-3 mr-1" /> {v.warranty_months} mo</Badge>}
                          </td>
                        );
                      })}
                    </tr>
                    <tr>
                      <td className="py-3 font-medium text-forest-700">Availability</td>
                      {products.map((p) => (
                        <td key={p.handle} className="py-3 px-2">
                          {p.in_stock ? (
                            <Badge variant="lime">In Stock</Badge>
                          ) : (
                            <Badge variant="destructive">Out of Stock</Badge>
                          )}
                        </td>
                      ))}
                    </tr>
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>

          {/* Specs rows */}
          <Card>
            <CardHeader>
              <CardTitle>Technical Specifications</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="overflow-x-auto">
                <table className="w-full">
                  <thead>
                    <tr className="text-left text-sm font-medium text-forest-500">
                      <th className="w-48 pb-2"></th>
                      {products.map((p) => (
                        <th key={p.handle} className="pb-2 px-2">
                          <Link href={`/products/${p.handle}`} className="font-medium text-forest-900 hover:underline">
                            {p.title}
                          </Link>
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {SPEC_ROWS.map((row) => (
                      <tr key={row.key}>
                        <td className="py-3 font-medium text-forest-700">{row.label}</td>
                        {products.map((p) => {
                          const value = p.specs[row.key];
                          const display = row.format ? row.format(value) : value;
                          return (
                            <td key={p.handle} className="py-3 px-2 text-forest-900">
                              {display ?? "—"}
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>

          {/* Use case tags */}
          <Card>
            <CardHeader>
              <CardTitle>Best For</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="overflow-x-auto">
                <table className="w-full">
                  <thead>
                    <tr className="text-left text-sm font-medium text-forest-500">
                      <th className="w-48 pb-2"></th>
                      {products.map((p) => (
                        <th key={p.handle} className="pb-2 px-2">
                          <Link href={`/products/${p.handle}`} className="font-medium text-forest-900 hover:underline">
                            {p.title}
                          </Link>
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <td className="py-3 font-medium text-forest-700">Use Cases</td>
                      {products.map((p) => (
                        <td key={p.handle} className="py-3 px-2">
                          <div className="flex flex-wrap gap-1">
                            {p.use_case_tags.map((tag) => (
                              <Badge key={tag} variant="sage" className="text-xs capitalize">
                                {tag}
                              </Badge>
                            ))}
                          </div>
                        </td>
                      ))}
                    </tr>
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>

          {/* What's in the box */}
          <Card>
            <CardHeader>
              <CardTitle>In the Box</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="overflow-x-auto">
                <table className="w-full">
                  <thead>
                    <tr className="text-left text-sm font-medium text-forest-500">
                      <th className="w-48 pb-2"></th>
                      {products.map((p) => (
                        <th key={p.handle} className="pb-2 px-2">
                          <Link href={`/products/${p.handle}`} className="font-medium text-forest-900 hover:underline">
                            {p.title}
                          </Link>
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <td className="py-3 font-medium text-forest-700">Accessories</td>
                      {products.map((p) => (
                        <td key={p.handle} className="py-3 px-2">
                          <ul className="space-y-1 text-sm text-forest-700">
                            {p.variants[0]?.accessories_included?.map((item: string, idx: number) => (
                              <li key={idx} className="flex items-center gap-1">
                                <CheckCircle className="h-3 w-3 text-lime-500" />
                                {item}
                              </li>
                            ))}
                          </ul>
                        </td>
                      ))}
                    </tr>
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>
        </div>
      </main>

      <Footer />
    </div>
  );
}