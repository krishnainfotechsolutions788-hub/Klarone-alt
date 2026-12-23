import { MetadataRoute } from "next";
import { getCatalog } from "@/lib/catalog";

export const dynamic = "force-dynamic";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const baseUrl = process.env.NEXT_PUBLIC_SITE_URL ?? "https://klarone.in";
  const isProduction = process.env.NEXT_PUBLIC_SITE_ENV === "production";

  if (!isProduction) {
    return [
      {
        url: baseUrl,
        lastModified: new Date(),
        changeFrequency: "weekly",
        priority: 1,
      },
    ];
  }

  const catalog = await getCatalog();
  const staticPages = [
    { url: baseUrl, priority: 1, changeFrequency: "weekly" as const },
    { url: `${baseUrl}/laptops`, priority: 0.9, changeFrequency: "daily" as const },
    { url: `${baseUrl}/compare`, priority: 0.7, changeFrequency: "weekly" as const },
    { url: `${baseUrl}/recommend`, priority: 0.5, changeFrequency: "monthly" as const },
    { url: `${baseUrl}/faq`, priority: 0.5, changeFrequency: "monthly" as const },
    { url: `${baseUrl}/about`, priority: 0.5, changeFrequency: "monthly" as const },
    { url: `${baseUrl}/warranty`, priority: 0.5, changeFrequency: "monthly" as const },
    { url: `${baseUrl}/shipping`, priority: 0.5, changeFrequency: "monthly" as const },
    { url: `${baseUrl}/payments`, priority: 0.5, changeFrequency: "monthly" as const },
    { url: `${baseUrl}/privacy`, priority: 0.3, changeFrequency: "yearly" as const },
    { url: `${baseUrl}/terms`, priority: 0.3, changeFrequency: "yearly" as const },
    { url: `${baseUrl}/refunds`, priority: 0.3, changeFrequency: "yearly" as const },
    { url: `${baseUrl}/cookies`, priority: 0.3, changeFrequency: "yearly" as const },
    { url: `${baseUrl}/accessibility`, priority: 0.3, changeFrequency: "yearly" as const },
  ];

  const collectionPages = [
    "gaming",
    "student",
    "business",
    "creator",
    "lightweight",
    "under-30000",
    "under-50000",
  ].map((handle) => ({
    url: `${baseUrl}/collections/${handle}`,
    priority: 0.8,
    changeFrequency: "daily" as const,
  }));

  const productPages = catalog.products
    .filter((p) => p.in_stock)
    .map((product) => ({
      url: `${baseUrl}/products/${product.handle}`,
      lastModified: product.created_at ? new Date(product.created_at) : new Date(),
      changeFrequency: "daily" as const,
      priority: 0.9,
    }));

  return [...staticPages, ...collectionPages, ...productPages];
}