"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import { useRouter, useSearchParams, usePathname } from "next/navigation";
import { Search, X, ChevronDown, ChevronUp, Filter, SlidersHorizontal } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Sheet, SheetContent, SheetTrigger, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { ProductCard } from "@/components/product-card";
import { AiChatTrigger } from "@/components/ai/ai-chat-trigger";
import {
  SearchResponse,
  SearchProduct,
  SearchSort,
  SEARCH_SORT_OPTIONS,
  SEARCH_FACET_LABELS,
  SearchFacetValue,
  SearchRelaxation,
  formatFacetValue,
  facetValueToQueryParams,
  buildSearchQueryString,
  SEARCH_BUDGET_BANDS,
} from "@klarone/shared";

const MAX_RECENT_SEARCHES = 5;
const DEBOUNCE_MS = 200;
const STORAGE_KEY = "klarone_recent_searches";

function getRecentSearches(): string[] {
  if (typeof window === "undefined") return [];
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    return stored ? JSON.parse(stored) : [];
  } catch {
    return [];
  }
}

function addRecentSearch(query: string) {
  if (typeof window === "undefined" || !query.trim()) return;
  const recent = getRecentSearches().filter((q) => q !== query);
  recent.unshift(query);
  localStorage.setItem(STORAGE_KEY, JSON.stringify(recent.slice(0, MAX_RECENT_SEARCHES)));
}

function clearRecentSearches() {
  if (typeof window === "undefined") return;
  localStorage.removeItem(STORAGE_KEY);
}

function useDebounce<T>(value: T, delay: number): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(timer);
  }, [value, delay]);
  return debounced;
}

export function SearchPage() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  // Parse URL params
  const urlQuery = searchParams.get("q") ?? "";
  const initialQuery = urlQuery;
  const sortParam = searchParams.get("sort") ?? "";
  const validSorts = SEARCH_SORT_OPTIONS.map((s) => s.value) as SearchSort[];
  const initialSort = validSorts.includes(sortParam as SearchSort)
    ? (sortParam as SearchSort)
    : "relevance";
  const initialFacets = searchParams.getAll("facet").filter(Boolean);

  // State
  const [query, setQuery] = useState(initialQuery);
  const debouncedQuery = useDebounce(query, DEBOUNCE_MS);
  const [sort, setSort] = useState(initialSort);
  const [selectedFacets, setSelectedFacets] = useState<Record<string, string[]>>({});
  const [response, setResponse] = useState<SearchResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showFilters, setShowFilters] = useState(false);
  const [showOverlay, setShowOverlay] = useState(false);
  const [overlayResults, setOverlayResults] = useState<SearchProduct[]>([]);
  const [overlayLoading, setOverlayLoading] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const lastSyncedUrlQueryRef = useRef(urlQuery);
  const lastSearchSignatureRef = useRef<string | null>(null);

  // Initialize selected facets from URL
  useEffect(() => {
    const facets: Record<string, string[]> = {};
    for (const [key, value] of searchParams.entries()) {
      if (key.startsWith("facet_")) {
        const facetKey = key.replace("facet_", "");
        if (!facets[facetKey]) facets[facetKey] = [];
        facets[facetKey].push(value);
      }
    }
    // Sync facet state from the URL (e.g. browser back/forward). Keep the
    // previous object when the parsed facets are unchanged to avoid refetch loops.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setSelectedFacets((prev) =>
      JSON.stringify(prev) === JSON.stringify(facets) ? prev : facets
    );
  }, [searchParams]);

  // Sync the query box when navigation changes the URL query (header search,
  // back/forward) without overriding what the shopper is currently typing.
  useEffect(() => {
    if (urlQuery === lastSyncedUrlQueryRef.current) return;
    lastSyncedUrlQueryRef.current = urlQuery;
    lastSearchSignatureRef.current = null;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setQuery(urlQuery);
  }, [urlQuery]);

  // Build search URL
  const buildUrl = useCallback(
    (params: Record<string, string | number | undefined | null>) => {
      const search = new URLSearchParams();
      for (const [key, value] of Object.entries(params)) {
        if (value !== undefined && value !== null && value !== "") {
          if (Array.isArray(value)) {
            value.forEach((v) => search.append(key, String(v)));
          } else {
            search.set(key, String(value));
          }
        }
      }
      // Convert facets to facet_ prefix for URL
      const facetEntries = Object.entries(selectedFacets).flatMap(([facet, values]) =>
        values.map((v) => [`facet_${facet}`, v])
      );
      for (const [key, value] of facetEntries) {
        search.append(key, value);
      }
      return `${pathname}?${search.toString()}`;
    },
    [pathname, selectedFacets]
  );

  // Fetch search results
  const fetchSearch = useCallback(
    async (searchQuery: string, isOverlay = false) => {
      const params: Record<string, string> = {};
      if (searchQuery) params.q = searchQuery;
      if (sort !== "relevance") params.sort = sort;
      if (Object.keys(selectedFacets).length > 0) {
        for (const [facet, values] of Object.entries(selectedFacets)) {
          for (const value of values) {
            const facetParams = facetValueToQueryParams(facet, value);
            for (const [k, v] of Object.entries(facetParams)) {
              params[k] = v;
            }
          }
        }
      }
      params.facets = "true";
      params.limit = isOverlay ? "5" : "20";

      if (isOverlay) {
        setOverlayLoading(true);
      } else {
        setLoading(true);
      }
      setError(null);

      try {
        const res = await fetch(`/api/search/suggest?q=${encodeURIComponent(searchQuery)}&${new URLSearchParams(params).toString()}`);
        if (!res.ok) throw new Error("Search failed");
        const data = await res.json();
        if (isOverlay) {
          setOverlayResults(data.products ?? []);
        } else {
          setResponse(data);
          // Only persist meaningful search state in the URL (not internal
          // facets/limit params). buildUrl appends active facet_* params.
          const urlParams: Record<string, string | undefined> = {};
          if (searchQuery) urlParams.q = searchQuery;
          if (sort !== "relevance") urlParams.sort = sort;
          lastSyncedUrlQueryRef.current = searchQuery;
          router.replace(buildUrl(urlParams), { scroll: false });
        }
      } catch (err: unknown) {
        if (!isOverlay) {
          setError(err instanceof Error ? err.message : "Search failed");
        }
      } finally {
        if (isOverlay) setOverlayLoading(false);
        else setLoading(false);
      }
    },
    [sort, selectedFacets, router, pathname, buildUrl]
  );

  // Search when the debounced query, sort or facets settle. The signature
  // guard prevents duplicate fetches from router.replace URL updates.
  const searchSignature = `${debouncedQuery}\u0000${sort}\u0000${JSON.stringify(selectedFacets)}`;
  useEffect(() => {
    if (!debouncedQuery.trim()) return;
    if (lastSearchSignatureRef.current === searchSignature) return;
    lastSearchSignatureRef.current = searchSignature;
    void fetchSearch(debouncedQuery);
  }, [searchSignature, debouncedQuery, fetchSearch]);

  // Handle facet toggle
  const toggleFacet = (facet: string, value: string | number) => {
    const current = selectedFacets[facet] ?? [];
    const valueStr = String(value);
    const next = current.includes(valueStr)
      ? current.filter((v) => v !== valueStr)
      : [...current, valueStr];

    const updated = { ...selectedFacets };
    if (next.length > 0) updated[facet] = next;
    else delete updated[facet];
    setSelectedFacets(updated);
  };

  // Handle constraint removal (zero-result relaxation)
  const removeConstraint = (key: string) => {
    const params = new URLSearchParams(searchParams.toString());
    if (key.startsWith("facet_")) {
      params.delete(key);
    } else {
      params.delete(key);
    }
    router.push(`${pathname}?${params.toString()}`);
  };

  // Handle sort change
  const handleSortChange = (value: string) => {
    setSort(value as SearchSort);
  };

  // Handle clear filters
  const handleClearFilters = () => {
    setSelectedFacets({});
    router.push(pathname + (query ? `?q=${encodeURIComponent(query)}` : ""));
  };

  const hasActiveFilters = Object.values(selectedFacets).some((v) => v.length > 0);

  // Focus input on mount
  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  // Render facet group
  const renderFacetGroup = (facet: string, values: SearchFacetValue[]) => {
    const activeValues = selectedFacets[facet] ?? [];
    const label = SEARCH_FACET_LABELS[facet] ?? facet;

    return (
      <AccordionItem key={facet} value={facet}>
        <AccordionTrigger className="flex items-center justify-between py-2 text-sm font-medium text-forest-950">
          {label} <span className="text-forest-400">{values.length}</span>
        </AccordionTrigger>
        <AccordionContent className="pt-2 pb-4">
          <div className="space-y-2">
            {values.slice(0, 12).map((item) => (
              <label key={`${facet}-${item.value}`} className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={activeValues.includes(String(item.value))}
                  onChange={() => toggleFacet(facet, item.value)}
                  className="h-4 w-4 rounded border-forest-300 text-forest-600 focus:ring-forest-500"
                />
                <span className="text-sm text-forest-700">{formatFacetValue(facet, item.value)}</span>
                <span className="ml-auto text-xs text-forest-400">({item.count})</span>
              </label>
            ))}
            {values.length > 12 && (
              <span className="text-xs text-forest-500">+{values.length - 12} more</span>
            )}
          </div>
        </AccordionContent>
      </AccordionItem>
    );
  };

  // Render active filter chips
  const renderActiveChips = () => {
    const chips: React.ReactNode[] = [];
    for (const [facet, values] of Object.entries(selectedFacets)) {
      for (const value of values) {
        chips.push(
          <Badge key={`${facet}-${value}`} variant="secondary" className="gap-1 mr-2 mb-2">
            {formatFacetValue(facet, value)}
            <button
              type="button"
              onClick={() => toggleFacet(facet, value)}
              className="ml-1 hover:text-forest-600"
              aria-label={`Remove ${formatFacetValue(facet, value)} filter`}
            >
              <X className="h-3 w-3" />
            </button>
          </Badge>
        );
      }
    }
    return chips;
  };

  // Render zero-result state
  if (response?.zero_result && !loading) {
    return (
      <div className="container mx-auto px-4 py-12">
        <div className="max-w-2xl mx-auto text-center">
          <Search className="mx-auto h-12 w-12 text-forest-300 mb-4" />
          <h1 className="text-2xl font-heading font-semibold text-forest-950 mb-2">
            No results for &ldquo;{query}&rdquo;
          </h1>
          <p className="text-forest-600 mb-8">Try one of these options:</p>

          {response.suggestions.length > 0 && (
            <div className="mb-6 space-y-3 text-left">
              <h3 className="font-medium text-forest-700">Suggested searches</h3>
              <div className="flex flex-wrap gap-2">
                {response.suggestions.map((suggestion) => (
                  <Button
                    key={suggestion}
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      setQuery(suggestion);
                      addRecentSearch(suggestion);
                      fetchSearch(suggestion);
                    }}
                  >
                    {suggestion}
                  </Button>
                ))}
              </div>
            </div>
          )}

          {response.relaxations && response.relaxations.length > 0 && (
            <div className="mb-6 space-y-3 text-left">
              <h3 className="font-medium text-forest-700">Broaden your search</h3>
              <div className="flex flex-wrap gap-2">
                {response.relaxations.map((relaxation) => (
                  <Button
                    key={relaxation.key}
                    variant="outline"
                    size="sm"
                    onClick={() => removeConstraint(relaxation.key)}
                  >
                    Search without &ldquo;{relaxation.label}&rdquo; ({relaxation.count} results)
                  </Button>
                ))}
              </div>
            </div>
          )}

          <AiChatTrigger
            entryPoint="search"
            size="lg"
            prefill={query}
            pageContext={{ source: "search_zero_result", query }}
            className="w-full md:w-auto gap-2"
          >
            <Search className="h-4 w-4" aria-hidden="true" />
            Ask Klarone AI
          </AiChatTrigger>
        </div>
      </div>
    );
  }

  // Render loading skeleton
  const renderSkeleton = () => (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
      {[...Array(8)].map((_, i) => (
        <Card key={i} className="h-72">
          <CardContent className="p-0">
            <Skeleton className="aspect-video w-full" />
            <div className="p-4 space-y-3">
              <Skeleton className="h-4 w-3/4" />
              <Skeleton className="h-4 w-1/2" />
              <Skeleton className="h-6 w-1/4" />
            </div>
          </CardContent>
        </Card>
      ))}
    </div>
  );

  return (
    <div className="min-h-screen bg-cream-50">
      {/* Search header */}
      <div className="border-b border-border bg-white sticky top-16 z-30">
        <div className="container mx-auto px-4 py-4">
          <div className="max-w-4xl mx-auto">
            <form onSubmit={(e) => e.preventDefault()} className="relative">
              <Search className="absolute left-4 top-1/2 -translate-y-1/2 h-5 w-5 text-forest-400" />
              <Input
                ref={inputRef}
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search laptops&hellip;"
                className="pl-10 pr-10 h-12 text-lg"
                autoComplete="off"
                aria-label="Search laptops"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery("")}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-forest-400 hover:text-forest-600"
                  aria-label="Clear search"
                >
                  <X className="h-5 w-5" />
                </button>
              )}
            </form>

            {/* Active filters chips */}
            {hasActiveFilters && (
              <div className="mt-4 flex flex-wrap items-center gap-2">
                <span className="text-sm text-forest-500 mr-2">Filters:</span>
                {renderActiveChips()}
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={handleClearFilters}
                  className="text-forest-500 hover:text-forest-700"
                >
                  Clear all
                </Button>
              </div>
            )}

            {/* Sort and filter toggles */}
            <div className="mt-4 flex flex-wrap items-center gap-3">
              <div className="flex items-center gap-2">
                <label htmlFor="sort" className="text-sm text-forest-600">
                  Sort:
                </label>
                <select
                  id="sort"
                  value={sort}
                  onChange={(e) => handleSortChange(e.target.value)}
                  className="border border-forest-200 rounded-lg px-3 py-2 text-sm bg-white focus:ring-2 focus:ring-forest-500"
                >
                  {SEARCH_SORT_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </div>

              <Button
                variant="outline"
                size="sm"
                onClick={() => setShowFilters(!showFilters)}
                className="gap-2"
              >
                <SlidersHorizontal className="h-4 w-4" />
                Filters {hasActiveFilters && (
                  <Badge variant="secondary" className="ml-1">
                    {Object.values(selectedFacets).reduce((sum, v) => sum + v.length, 0)}
                  </Badge>
                )}
              </Button>
            </div>
          </div>
        </div>
      </div>

      {/* Mobile filter sheet */}
      <Sheet open={showFilters} onOpenChange={setShowFilters}>
        <SheetContent className="w-full sm:max-w-md p-0">
          <SheetHeader className="px-6 py-4 border-b">
            <SheetTitle className="flex items-center justify-between">
              Filters
              <Button variant="ghost" size="sm" onClick={handleClearFilters}>
                Clear all
              </Button>
            </SheetTitle>
          </SheetHeader>
          <div className="p-6 overflow-y-auto max-h-[calc(100vh-120px)]">
            <Accordion type="multiple" className="space-y-2">
              {response?.facets &&
                Object.entries(response.facets).map(([facet, values]) =>
                  renderFacetGroup(facet, values)
                )}
            </Accordion>
          </div>
        </SheetContent>
      </Sheet>

      {/* Results */}
      <main className="container mx-auto px-4 py-8">
        <div className="max-w-6xl mx-auto">
          {error && (
            <div className="mb-6 p-4 bg-red-50 border border-red-200 rounded-lg text-red-700">
              {error}
              <Button variant="outline" size="sm" className="ml-4" onClick={() => fetchSearch(query)}>
                Retry
              </Button>
            </div>
          )}

          {!loading && !response && !query && (
            <div className="text-center py-12">
              <Search className="mx-auto h-12 w-12 text-forest-300 mb-4" />
              <h2 className="text-xl font-heading font-semibold text-forest-950 mb-2">
                Start your search
              </h2>
              <p className="text-forest-600 mb-6">
                Type a model, use case, or budget to find your perfect laptop.
              </p>
              <div className="flex flex-wrap justify-center gap-2">
                {[
                  "gaming laptop",
                  "student laptop under 30000",
                  "lightweight laptop",
                  "Dell Latitude 5420",
                  "coding laptop 16GB",
                ].map((suggestion) => (
                  <Button
                    key={suggestion}
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      setQuery(suggestion);
                      addRecentSearch(suggestion);
                      fetchSearch(suggestion);
                    }}
                  >
                    {suggestion}
                  </Button>
                ))}
              </div>
            </div>
          )}

          {response && (
            <>
              <div className="mb-4 flex items-center justify-between">
                <p className="text-sm text-forest-600">
                  {response.count} {response.count === 1 ? "result" : "results"}
                  {response.normalized_query && (
                    <> for &ldquo;{response.normalized_query}&rdquo;</>
                  )}
                </p>
              </div>

              {loading ? (
                renderSkeleton()
              ) : response.products.length > 0 ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
                  {response.products.map((product) => (
                    <ProductCard key={product.id} product={product} />
                  ))}
                </div>
              ) : (
                <div className="text-center py-12">
                  <p className="text-forest-600">No products match your filters.</p>
                  <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                    <Button variant="outline" onClick={handleClearFilters}>
                      Clear all filters
                    </Button>
                    <AiChatTrigger
                      entryPoint="search"
                      variant="lime"
                      prefill={query || "Help me find a laptop"}
                      pageContext={{ source: "search_no_filter_match", query }}
                    >
                      <Search className="h-4 w-4" aria-hidden="true" />
                      Ask Klarone AI
                    </AiChatTrigger>
                  </div>
                </div>
              )}

              {/* Pagination */}
              {response.count > response.limit && (
                <div className="mt-8 flex items-center justify-center gap-2">
                  <Button
                    variant="outline"
                    disabled={response.offset === 0}
                    onClick={() => {
                      const params = new URLSearchParams(searchParams.toString());
                      params.set("offset", String(Math.max(0, response.offset - response.limit)));
                      router.push(`${pathname}?${params.toString()}`);
                    }}
                  >
                    Previous
                  </Button>
                  <span className="text-sm text-forest-600">
                    Page {Math.floor(response.offset / response.limit) + 1} of{" "}
                    {Math.ceil(response.count / response.limit)}
                  </span>
                  <Button
                    variant="outline"
                    disabled={response.offset + response.limit >= response.count}
                    onClick={() => {
                      const params = new URLSearchParams(searchParams.toString());
                      params.set("offset", String(response.offset + response.limit));
                      router.push(`${pathname}?${params.toString()}`);
                    }}
                  >
                    Next
                  </Button>
                </div>
              )}

              {/* Closest matches */}
              {response.closest_matches && response.closest_matches.length > 0 && (
                <div className="mt-12">
                  <h3 className="text-lg font-heading font-semibold text-forest-950 mb-4">
                    Closest matches
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                    {response.closest_matches.map((product) => (
                      <ProductCard key={product.id} product={product} />
                    ))}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </main>

      {/* Search overlay for header */}
      <SearchOverlay
        isOpen={showOverlay}
        onClose={() => setShowOverlay(false)}
        query={query}
        onQueryChange={setQuery}
        results={overlayResults}
        loading={overlayLoading}
        recentSearches={getRecentSearches()}
        onSearch={(q) => {
          addRecentSearch(q);
          setShowOverlay(false);
          fetchSearch(q);
        }}
      />
    </div>
  );
}

// Search Overlay Component
interface SearchOverlayProps {
  isOpen: boolean;
  onClose: () => void;
  query: string;
  onQueryChange: (q: string) => void;
  results: SearchProduct[];
  loading: boolean;
  recentSearches: string[];
  onSearch: (q: string) => void;
}

function SearchOverlay({ isOpen, ...rest }: SearchOverlayProps) {
  if (!isOpen) return null;
  return <SearchOverlayPanel {...rest} />;
}

function SearchOverlayPanel({
  onClose,
  query,
  onQueryChange,
  results,
  loading,
  recentSearches,
  onSearch,
}: Omit<SearchOverlayProps, "isOpen">) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [highlightedIndex, setHighlightedIndex] = useState(-1);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    const maxIndex = results.length + (recentSearches.length > 0 ? 1 : 0) - 1;
    switch (e.key) {
      case "ArrowDown":
        e.preventDefault();
        setHighlightedIndex((prev) => Math.min(prev + 1, maxIndex));
        break;
      case "ArrowUp":
        e.preventDefault();
        setHighlightedIndex((prev) => Math.max(prev - 1, -1));
        break;
      case "Enter":
        e.preventDefault();
        if (highlightedIndex >= 0 && highlightedIndex < results.length) {
          onSearch(results[highlightedIndex].handle);
        } else if (query.trim()) {
          onSearch(query);
        }
        break;
      case "Escape":
        onClose();
        break;
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm"
      onClick={onClose}
      aria-hidden="true"
    >
      <div className="fixed top-24 left-1/2 -translate-x-1/2 w-full max-w-2xl bg-white rounded-xl shadow-xl border border-forest-200 overflow-hidden" onClick={(e) => e.stopPropagation()}>
        <div className="p-4 border-b border-forest-100">
          <form onSubmit={(e) => e.preventDefault()} className="relative">
            <Search className="absolute left-4 top-1/2 -translate-y-1/2 h-5 w-5 text-forest-400" />
            <Input
              ref={inputRef}
              type="search"
              value={query}
              onChange={(e) => onQueryChange(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="Search laptops&hellip;"
              className="pl-10 pr-10 h-12 text-lg"
              autoFocus
            />
            {query && (
              <button
                type="button"
                onClick={() => onQueryChange("")}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-forest-400 hover:text-forest-600"
              >
                <X className="h-5 w-5" />
              </button>
            )}
          </form>
        </div>

        <div className="max-h-[60vh] overflow-y-auto">
          {recentSearches.length > 0 && query.length === 0 && !loading && (
            <div className="p-4 border-b border-forest-100">
              <h4 className="text-sm font-medium text-forest-700 mb-2 flex items-center gap-2">
                <Search className="h-4 w-4" /> Recent searches
                <Button variant="ghost" size="sm" className="ml-auto" onClick={clearRecentSearches}>
                  Clear
                </Button>
              </h4>
              <div className="flex flex-wrap gap-2">
                {recentSearches.map((search) => (
                  <Button
                    key={search}
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      onQueryChange(search);
                      onSearch(search);
                    }}
                  >
                    {search}
                  </Button>
                ))}
              </div>
            </div>
          )}

          {loading && (
            <div className="p-4 space-y-3">
              {[...Array(3)].map((_, i) => (
                <Skeleton key={i} className="h-16 w-full" />
              ))}
            </div>
          )}

          {!loading && results.length > 0 && (
            <div className="divide-y divide-forest-100">
              {results.map((product, index) => (
                <button
                  key={product.id}
                  onClick={() => onSearch(product.handle)}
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

          {!loading && results.length === 0 && query.length > 0 && (
            <div className="p-8 text-center text-forest-500">
              No results for &ldquo;{query}&rdquo;
            </div>
          )}

          {!loading && query.length === 0 && recentSearches.length === 0 && (
            <div className="p-8 text-center text-forest-500">
              Start typing to search&hellip;
            </div>
          )}

          {!loading && query.length > 0 && (
            <div className="p-4 border-t border-forest-100">
              <Button
                variant="outline"
                className="w-full"
                onClick={() => onSearch(query)}
              >
                See all results for &ldquo;{query}&rdquo;
              </Button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}