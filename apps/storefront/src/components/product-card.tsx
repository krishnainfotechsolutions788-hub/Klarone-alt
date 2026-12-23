"use client";
import Image from "next/image";
import Link from "next/link";
import { Card, CardContent, CardFooter } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { formatInr, discountPercent } from "@klarone/shared";
import type { CatalogProduct, CatalogVariant, SearchProduct } from "@klarone/shared";

type ProductCardProduct = CatalogProduct | SearchProduct;

function isSearchProduct(product: ProductCardProduct): product is SearchProduct {
  return "variant_id" in product;
}

function getBestVariant(product: ProductCardProduct): CatalogVariant | SearchProduct | null {
  if (isSearchProduct(product)) {
    return product;
  }
  const inStock = product.variants.filter((v) => v.in_stock);
  const source = inStock.length > 0 ? inStock : product.variants;
  return source.reduce((best, v) => (v.price_paise < best.price_paise ? v : best), source[0]) ?? null;
}

function getPrice(product: ProductCardProduct): number {
  if (isSearchProduct(product)) return product.price_paise;
  const variant = getBestVariant(product);
  return variant?.price_paise ?? 0;
}

function getMrp(product: ProductCardProduct): number | null {
  if (isSearchProduct(product)) return product.mrp_paise ?? null;
  const variant = getBestVariant(product);
  return variant?.mrp_paise ?? null;
}

function getGrade(product: ProductCardProduct): string {
  if (isSearchProduct(product)) return product.grade ?? "A";
  const inStock = product.variants.filter((v) => v.in_stock);
  const source = inStock.length > 0 ? inStock : product.variants;
  const variant = source.reduce((best, v) => (v.price_paise < best.price_paise ? v : best), source[0]) ?? null;
  return variant?.grade_code ?? "A";
}

function getInStock(product: ProductCardProduct): boolean {
  if (isSearchProduct(product)) return product.in_stock;
  const variant = getBestVariant(product);
  return variant?.in_stock ?? false;
}

function getThumbnail(product: ProductCardProduct): string {
  return isSearchProduct(product) ? product.thumbnail_url : product.thumbnail;
}

function getUseCaseTags(product: ProductCardProduct): string[] {
  return product.use_case_tags;
}

function getBadges(product: ProductCardProduct): string[] {
  return product.badges;
}

function getSpecs(product: ProductCardProduct) {
  return product.specs;
}

function getBrand(product: ProductCardProduct): string {
  return product.brand;
}

function getTitle(product: ProductCardProduct): string {
  return product.title;
}

function getSubtitle(product: ProductCardProduct): string {
  return isSearchProduct(product) ? "" : product.subtitle;
}

function getHandle(product: ProductCardProduct): string {
  return product.handle;
}

interface ProductCardProps {
  product: ProductCardProduct;
  priority?: boolean;
}

export function ProductCard({ product, priority = false }: ProductCardProps) {
  const variant = getBestVariant(product);
  const price = getPrice(product);
  const mrp = getMrp(product);
  const discount = mrp && mrp > price ? discountPercent(price, mrp) : 0;
  const grade = getGrade(product);
  const inStock = getInStock(product);
  const thumbnail = getThumbnail(product);
  const useCaseTags = getUseCaseTags(product);
  const badges = getBadges(product);
  const specs = getSpecs(product);
  const brand = getBrand(product);
  const title = getTitle(product);
  const subtitle = getSubtitle(product);
  const handle = getHandle(product);

  return (
    <Link href={`/products/${handle}`} className="block">
      <Card className="overflow-hidden flex flex-col h-full">
        {/* Image */}
        <div className="relative aspect-[4/3] bg-sage-100 overflow-hidden">
          {thumbnail && (
            <Image
              src={thumbnail}
              alt={title}
              fill
              sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw"
              className="object-cover transition-transform duration-300 hover:scale-105"
              priority={priority}
            />
          )}
          {badges.length > 0 && (
            <div className="absolute top-2 left-2 flex flex-col gap-1">
              {badges.slice(0, 2).map((badge) => (
                <Badge key={badge} variant={badge === "bestseller" ? "bestseller" : "lime"}>
                  {badge === "bestseller" ? "Best Seller" : badge}
                </Badge>
              ))}
            </div>
          )}
          {variant && (
            <div className="absolute top-2 right-2 flex gap-1">
              <Badge variant={`grade${grade}` as "gradeA" | "gradeB" | "gradeC"}>
                Grade {grade}
              </Badge>
            </div>
          )}
        </div>

        {/* Content */}
        <CardContent className="flex-1 flex flex-col p-4 pt-4">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="text-xs font-medium text-forest-700 uppercase tracking-wide">{brand}</p>
              <h2 className="mt-1 text-base font-heading font-semibold text-forest-950 line-clamp-1">{title}</h2>
              {subtitle && (
                <p className="mt-1 text-sm text-forest-600 line-clamp-1">{subtitle}</p>
              )}
            </div>
          </div>

          {/* Use case tags */}
          {useCaseTags.length > 0 && (
            <div className="mt-3 flex flex-wrap gap-1">
              {useCaseTags.slice(0, 3).map((tag) => (
                <Badge key={tag} variant="sage" className="text-xs">
                  {tag.charAt(0).toUpperCase() + tag.slice(1)}
                </Badge>
              ))}
            </div>
          )}

          {/* Specs summary */}
          <div className="mt-3 flex flex-wrap items-center gap-3 text-xs text-forest-600">
            <span>{specs.ram_gb} GB RAM</span>
            <span>{specs.storage_gb} GB {specs.storage_type}</span>
            {specs.gpu_type === "dedicated" && <span>{specs.gpu_model}</span>}
            <span>{specs.screen_size_in}″</span>
            <span>{specs.weight_kg.toFixed(2)} kg</span>
          </div>
        </CardContent>

        {/* Footer with price */}
        <CardFooter className="flex flex-col gap-2 p-4 pb-4 pt-0 border-t border-border/50">
          <div className="flex items-baseline gap-2 flex-wrap">
            {price > 0 && (
              <>
                <span className="text-lg font-heading font-bold text-forest-950">{formatInr(price)}</span>
                {mrp && mrp > price && (
                  <span className="text-sm line-through text-forest-500">{formatInr(mrp)}</span>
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
            <Button variant={inStock ? "default" : "outline"} className="flex-1" disabled={!inStock}>
              {inStock ? "View details" : "Out of stock"}
            </Button>
          </div>
        </CardFooter>
      </Card>
    </Link>
  );
}