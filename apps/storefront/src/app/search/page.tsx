import { Metadata } from "next";
import { Suspense } from "react";
import { SearchPage } from "@/components/search-page";

export const metadata: Metadata = {
  title: "Search — Klarone",
  description: "Find your perfect refurbished laptop. Search by use case, specs, brand, or budget.",
  robots: "noindex, follow",
};

function SearchPageFallback() {
  return (
    <div className="container mx-auto px-4 py-12">
      <div className="max-w-2xl mx-auto text-center">
        <div className="animate-pulse space-y-4">
          <div className="h-8 w-64 bg-forest-100 rounded mx-auto" />
          <div className="h-4 w-48 bg-forest-100 rounded mx-auto" />
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {[...Array(6)].map((_, i) => (
              <div key={i} className="h-72 bg-forest-100 rounded" />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

export default function SearchPageClient() {
  return (
    <Suspense fallback={<SearchPageFallback />}>
      <SearchPage />
    </Suspense>
  );
}