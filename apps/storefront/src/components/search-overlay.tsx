"use client";

import { useState, useRef, useCallback } from "react";
import { Search, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import type { SearchProduct } from "@klarone/shared";

interface SearchOverlayProps {
  isOpen: boolean;
  onClose: () => void;
  query: string;
  onQueryChange: (q: string) => void;
  results: SearchProduct[];
  loading: boolean;
  onSearch: (q: string) => void;
  inputRef: React.RefObject<HTMLInputElement | null>;
  onKeyDown: (e: React.KeyboardEvent) => void;
}

const POPULAR_SEARCHES = [
  "gaming laptop",
  "student laptop under 30000",
  "lightweight laptop",
  "Dell Latitude 5420",
  "coding laptop 16GB",
];

function getRecentSearches(): string[] {
  if (typeof window === "undefined") return [];
  try {
    const stored = localStorage.getItem("klarone_recent_searches");
    return stored ? JSON.parse(stored) : [];
  } catch {
    return [];
  }
}

function addRecentSearch(query: string) {
  if (typeof window === "undefined" || !query.trim()) return;
  const recent = getRecentSearches().filter((q) => q !== query);
  recent.unshift(query);
  localStorage.setItem("klarone_recent_searches", JSON.stringify(recent.slice(0, 5)));
}

export function SearchOverlay({ isOpen, ...rest }: SearchOverlayProps) {
  if (!isOpen) return null;
  return <SearchOverlayPanel {...rest} />;
}

function SearchOverlayPanel({
  onClose,
  query,
  onQueryChange,
  results,
  loading,
  onSearch,
  inputRef,
  onKeyDown,
}: Omit<SearchOverlayProps, "isOpen">) {
  const [highlightedIndex, setHighlightedIndex] = useState(-1);
  const [showPopular, setShowPopular] = useState(query.length === 0);
  const overlayRef = useRef<HTMLDivElement>(null);

  const handleQueryInput = (value: string) => {
    setHighlightedIndex(-1);
    setShowPopular(value.length === 0);
    onQueryChange(value);
  };

  const handleKeyDownInternal = useCallback(
    (e: React.KeyboardEvent) => {
      const maxIndex = results.length - 1;
      switch (e.key) {
        case "ArrowDown":
          e.preventDefault();
          if (highlightedIndex < maxIndex) {
            setHighlightedIndex((prev) => prev + 1);
          }
          break;
        case "ArrowUp":
          e.preventDefault();
          if (highlightedIndex > 0) {
            setHighlightedIndex((prev) => prev - 1);
          } else if (highlightedIndex === 0) {
            setHighlightedIndex(-1);
            inputRef.current?.focus();
          }
          break;
        case "Enter":
          e.preventDefault();
          if (highlightedIndex >= 0 && highlightedIndex < results.length) {
            addRecentSearch(results[highlightedIndex].handle);
            onSearch(results[highlightedIndex].handle);
          } else if (query.trim()) {
            addRecentSearch(query);
            onSearch(query);
          }
          break;
        case "Escape":
          onClose();
          break;
      }
      onKeyDown(e);
    },
    [highlightedIndex, results, query, inputRef, onSearch, onClose, onKeyDown]
  );

  return (
    <div
      ref={overlayRef}
      className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm"
      onClick={onClose}
      aria-hidden="true"
    >
      <div
        className="fixed top-20 left-1/2 -translate-x-1/2 w-full max-w-2xl bg-white rounded-xl shadow-xl border border-forest-200 overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="p-4 border-b border-forest-100">
          <form onSubmit={(e) => e.preventDefault()} className="relative">
            <Search className="absolute left-4 top-1/2 -translate-y-1/2 h-5 w-5 text-forest-400" />
            <Input
              ref={inputRef}
              type="search"
              value={query}
              onChange={(e) => handleQueryInput(e.target.value)}
              onKeyDown={handleKeyDownInternal}
              placeholder="Search laptops&hellip;"
              className="pl-10 pr-10 h-12 text-lg"
              autoFocus
            />
            {query && (
              <button
                type="button"
                onClick={() => handleQueryInput("")}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-forest-400 hover:text-forest-600"
                aria-label="Clear search"
              >
                <X className="h-5 w-5" />
              </button>
            )}
          </form>
        </div>

        <div className="max-h-[65vh] overflow-y-auto">
          {/* Popular searches when empty */}
          {query.length === 0 && !loading && showPopular && (
            <div className="p-4 border-b border-forest-100">
              <h4 className="text-sm font-medium text-forest-700 mb-3 flex items-center gap-2">
                <Search className="h-4 w-4" /> Popular searches
              </h4>
              <div className="flex flex-wrap gap-2">
                {POPULAR_SEARCHES.map((search) => (
                  <Button
                    key={search}
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      onQueryChange(search);
                      addRecentSearch(search);
                      onSearch(search);
                    }}
                  >
                    {search}
                  </Button>
                ))}
              </div>
            </div>
          )}

          {/* Recent searches when empty */}
          {query.length === 0 && !loading && !showPopular && (
            <div className="p-4 border-b border-forest-100">
              <div className="flex items-center justify-between mb-3">
                <h4 className="text-sm font-medium text-forest-700 flex items-center gap-2">
                  <Search className="h-4 w-4" /> Recent searches
                </h4>
                <Button variant="ghost" size="sm" onClick={() => setShowPopular(true)}>
                  Popular
                </Button>
              </div>
              {getRecentSearches().length > 0 ? (
                <div className="flex flex-wrap gap-2">
                  {getRecentSearches().map((search) => (
                    <Button
                      key={search}
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        onQueryChange(search);
                        addRecentSearch(search);
                        onSearch(search);
                      }}
                    >
                      {search}
                    </Button>
                  ))}
                </div>
              ) : (
                <p className="text-sm text-forest-500 text-center py-4">No recent searches yet</p>
              )}
            </div>
          )}

          {/* Loading skeleton */}
          {loading && (
            <div className="p-4 space-y-3">
              {[...Array(3)].map((_, i) => (
                <Skeleton key={i} className="h-16 w-full" />
              ))}
            </div>
          )}

          {/* Results */}
          {!loading && results.length > 0 && (
            <div className="divide-y divide-forest-100">
              {results.map((product, index) => (
                <button
                  key={product.id}
                  onClick={() => {
                    addRecentSearch(product.handle);
                    onSearch(product.handle);
                  }}
                  className={`w-full p-3 text-left hover:bg-cream-50 transition-colors ${
                    highlightedIndex === index ? "bg-cream-50" : ""
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <img
                      src={product.thumbnail_url}
                      alt=""
                      className="h-16 w-16 object-cover rounded-lg bg-forest-50"
                    />
                    <div className="flex-1 min-w-0">
                      <p className="font-medium text-forest-950 truncate">{product.title}</p>
                      <p className="text-sm text-forest-500">{product.brand} {product.model}</p>
                      <p className="text-sm font-semibold text-forest-950">
                        {product.price_paise ? `₹${(product.price_paise / 100).toLocaleString("en-IN")}` : "Price on request"}
                      </p>
                    </div>
                  </div>
                </button>
              ))}
            </div>
          )}

          {/* No results */}
          {!loading && results.length === 0 && query.length > 0 && (
            <div className="p-8 text-center text-forest-500">
              No results for &ldquo;{query}&rdquo;
            </div>
          )}

          {/* See all results */}
          {!loading && query.length > 0 && (
            <div className="p-4 border-t border-forest-100">
              <Button
                variant="outline"
                className="w-full"
                onClick={() => {
                  addRecentSearch(query);
                  onSearch(query);
                }}
              >
                See all results for &ldquo;{query}&rdquo;
              </Button>
            </div>
          )}

          {/* Empty state */}
          {!loading && query.length === 0 && getRecentSearches().length === 0 && !showPopular && (
            <div className="p-8 text-center text-forest-500">
              Start typing to search&hellip;
            </div>
          )}
        </div>
      </div>
    </div>
  );
}