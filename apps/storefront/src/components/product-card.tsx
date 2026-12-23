"use client";
import Image from "next/image";
import Link from "next/link";
import { Card, CardContent, CardFooter } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { formatInr, discountPercent } from "@klarone/shared";
import type { CatalogProduct, CatalogVariant } from "@klarone/shared";

interface ProductCardProps {
  product: CatalogProduct;
  priority?: boolean;
}

function getBestVariant(product: CatalogProduct): CatalogVariant | null {
  const inStock = product.variants.filter((v) => v.in_stock);
  const source = inStock.length > 0 ? inStock : product.variants;
  return source.reduce((best, v) => (v.price_paise < best.price_paise ? v : best), source[0]) ?? null;
}

export function ProductCard({ product, priority = false }: ProductCardProps) {
  const variant = getBestVariant(product);
  const discount = variant && variant.mrp_paise ? discountPercent(variant.price_paise, variant.mrp_paise) : 0;

  return (
    <Link href={`/products/${product.handle}`} className="block">
      <Card className="overflow-hidden flex flex-col h-full">
        {/* Image */}
        <div className="relative aspect-[4/3] bg-sage-100 overflow-hidden">
          {product.thumbnail && (
            <Image
              src={product.thumbnail}
              alt={product.title}
              fill
              sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw"
              className="object-cover transition-transform duration-300 hover:scale-105"
              priority={priority}
            />
          )}
          {product.badges.length > 0 && (
            <div className="absolute top-2 left-2 flex flex-col gap-1">
              {product.badges.slice(0, 2).map((badge) => (
                <Badge key={badge} variant={badge === "bestseller" ? "bestseller" : "lime"}>
                  {badge === "bestseller" ? "Best Seller" : badge}
                </Badge>
              ))}
            </div>
          )}
          {variant && (
            <div className="absolute top-2 right-2 flex gap-1">
              <Badge variant={`grade${variant.grade_code}` as "gradeA" | "gradeB" | "gradeC"}>
                Grade {variant.grade_code}
              </Badge>
            </div>
          )}
        </div>

        {/* Content */}
        <CardContent className="flex-1 flex flex-col p-4 pt-4">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="text-xs font-medium text-forest-700 uppercase tracking-wide">{product.brand}</p>
              <h2 className="mt-1 text-base font-heading font-semibold text-forest-950 line-clamp-1">{product.title}</h2>
              {product.subtitle && (
                <p className="mt-1 text-sm text-forest-600 line-clamp-1">{product.subtitle}</p>
              )}
            </div>
          </div>

          {/* Use case tags */}
          {product.use_case_tags.length > 0 && (
            <div className="mt-3 flex flex-wrap gap-1">
              {product.use_case_tags.slice(0, 3).map((tag) => (
                <Badge key={tag} variant="sage" className="text-xs">
                  {tag.charAt(0).toUpperCase() + tag.slice(1)}
                </Badge>
              ))}
            </div>
          )}

          {/* Specs summary */}
          <div className="mt-3 flex flex-wrap items-center gap-3 text-xs text-forest-600">
            <span>{product.specs.ram_gb} GB RAM</span>
            <span>{product.specs.storage_gb} GB {product.specs.storage_type}</span>
            {product.specs.gpu_type === "dedicated" && <span>{product.specs.gpu_model}</span>}
            <span>{product.specs.screen_size_in}″</span>
            <span>{product.specs.weight_kg.toFixed(2)} kg</span>
          </div>
        </CardContent>

        {/* Footer with price */}
        <CardFooter className="flex flex-col gap-2 p-4 pb-4 pt-0 border-t border-border/50">
          <div className="flex items-baseline gap-2 flex-wrap">
            {variant && (
              <>
                <span className="text-lg font-heading font-bold text-forest-950">{formatInr(variant.price_paise)}</span>
                {variant.mrp_paise && variant.mrp_paise > variant.price_paise && (
                  <span className="text-sm line-through text-forest-500">{formatInr(variant.mrp_paise)}</span>
                )}
                {discount > 0 && (
                  <Badge variant="lime" className="text-xs">
                    {discount}% off
                  </Badge>
                )}
              </>
            )}
          </div>
          <div className="flex items-center gap-2">
            <Button variant={variant?.in_stock ? "default" : "outline"} className="flex-1" disabled={!variant?.in_stock}>
              {variant?.in_stock ? "View details" : "Out of stock"}
            </Button>
          </div>
        </CardFooter>
      </Card>
    </Link>
  );
}