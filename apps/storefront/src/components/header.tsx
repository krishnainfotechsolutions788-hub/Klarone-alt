"use client";
import Link from "next/link";
import { useState, useRef, useEffect } from "react";
import { Sheet, SheetContent, SheetTrigger } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { Menu, ShoppingBag, Search, Sparkles, UserRound } from "lucide-react";
import { SearchOverlay } from "@/components/search-overlay";
import { useCart } from "@/components/cart-provider";
import { AiChatTrigger } from "@/components/ai/ai-chat-trigger";
import type { SearchProduct } from "@klarone/shared";

const navigation = [
  { name: "Laptops", href: "/laptops" },
  { name: "Gaming", href: "/collections/gaming" },
  { name: "Student", href: "/collections/student" },
  { name: "Business", href: "/collections/business" },
  { name: "Creator", href: "/collections/creator" },
  { name: "Lightweight", href: "/collections/lightweight" },
  { name: "Under ₹30K", href: "/collections/under-30000" },
  { name: "Under ₹50K", href: "/collections/under-50000" },
  { name: "Compare", href: "/compare" },
  { name: "AI Recommend", href: "/recommend" },
];

export function Header() {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [searchOverlayOpen, setSearchOverlayOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [overlayResults, setOverlayResults] = useState<SearchProduct[]>([]);
  const { itemCount, setDrawerOpen } = useCart();
  const [overlayLoading, setOverlayLoading] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const fetchOverlayResults = async (q: string) => {
    if (!q.trim()) {
      setOverlayResults([]);
      return;
    }
    setOverlayLoading(true);
    try {
      const res = await fetch(`/api/search/suggest?q=${encodeURIComponent(q)}&limit=5&facets=false`);
      if (!res.ok) throw new Error("Search failed");
      const data = await res.json();
      setOverlayResults(data.products ?? []);
    } catch {
      setOverlayResults([]);
    } finally {
      setOverlayLoading(false);
    }
  };

  const handleSearch = (q: string) => {
    setSearchOverlayOpen(false);
    if (q.trim()) {
      window.location.href = `/search?q=${encodeURIComponent(q)}`;
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") {
      setSearchOverlayOpen(false);
    }
  };

  useEffect(() => {
    if (searchOverlayOpen) {
      inputRef.current?.focus();
    }
  }, [searchOverlayOpen]);

  const debouncedFetch = useRef<ReturnType<typeof setTimeout> | null>(null);
  const handleQueryChange = (q: string) => {
    setSearchQuery(q);
    if (debouncedFetch.current) clearTimeout(debouncedFetch.current);
    debouncedFetch.current = setTimeout(() => fetchOverlayResults(q), 200);
  };

  return (
    <>
      <header className="sticky top-0 z-40 w-full border-b border-border bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/80">
        <div className="container mx-auto flex h-16 items-center justify-between px-4">
          {/* Logo */}
          <Link href="/" className="flex items-center gap-2 font-heading text-xl font-semibold text-forest-950" aria-label="Klarone home">
            <span className="relative flex h-8 w-8 items-center justify-center rounded-full bg-forest-950 text-cream-50">
              K
            </span>
            <span className="hidden sm:block">Klarone</span>
          </Link>

          {/* Desktop navigation */}
          <nav className="hidden md:flex md:items-center md:gap-1">
            {navigation.map((item) => (
              <Link
                key={item.name}
                href={item.href}
                className="text-sm font-medium text-forest-700 transition-colors hover:text-forest-950 px-3 py-2 rounded-full"
              >
                {item.name}
              </Link>
            ))}
          </nav>

          {/* Desktop actions */}
          <div className="hidden md:flex md:items-center md:gap-3">
            {/* Search button */}
            <Button
              variant="ghost"
              size="icon"
              className="relative"
              onClick={() => setSearchOverlayOpen(true)}
              aria-label="Search"
            >
              <Search className="h-5 w-5" />
            </Button>

            <AiChatTrigger
              entryPoint="nav"
              variant="lime"
              size="sm"
              className="gap-1.5 font-semibold shadow-none"
            >
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              Ask AI
            </AiChatTrigger>
            <Link href="/compare" className="text-sm font-medium text-forest-700 hover:text-forest-950 px-3 py-2 rounded-full">
              Compare
            </Link>
            <Link
              href="/account"
              className="rounded-full p-2 text-forest-700 transition-colors hover:bg-muted hover:text-forest-950"
              aria-label="Your account"
              title="Your account"
            >
              <UserRound className="h-5 w-5" />
            </Link>
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              className="relative p-2 text-forest-700 hover:text-forest-950 rounded-full"
              aria-label={`Open cart${itemCount > 0 ? ` (${itemCount} item${itemCount === 1 ? "" : "s"})` : ""}`}
            >
              <ShoppingBag className="h-5 w-5" />
              {itemCount > 0 && (
                <span className="absolute -top-1 -right-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-lime-400 px-1 text-xs font-bold text-forest-950">
                  {itemCount > 9 ? "9+" : itemCount}
                </span>
              )}
            </button>
          </div>

          {/* Mobile cart + menu trigger */}
          <div className="flex items-center gap-1 md:hidden">
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              className="relative rounded-full p-2 text-forest-700 hover:text-forest-950"
              aria-label={`Open cart${itemCount > 0 ? ` (${itemCount} item${itemCount === 1 ? "" : "s"})` : ""}`}
            >
              <ShoppingBag className="h-5 w-5" />
              {itemCount > 0 && (
                <span className="absolute -top-1 -right-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-lime-400 px-1 text-xs font-bold text-forest-950">
                  {itemCount > 9 ? "9+" : itemCount}
                </span>
              )}
            </button>
            <Sheet open={mobileMenuOpen} onOpenChange={setMobileMenuOpen}>
              <SheetTrigger asChild>
                <Button variant="ghost" size="icon" aria-label="Open menu">
                  <Menu className="h-6 w-6" />
                </Button>
              </SheetTrigger>
              <SheetContent className="p-0" defaultTitle="Menu" closeLabel="Close menu">
              <nav className="flex flex-col gap-2 p-6">
                {navigation.map((item) => (
                  <Link
                    key={item.name}
                    href={item.href}
                    className="text-base font-medium text-forest-700 hover:text-forest-950 px-3 py-3 rounded-full"
                    onClick={() => setMobileMenuOpen(false)}
                  >
                    {item.name}
                  </Link>
                ))}
                <Separator className="my-4" />
                <AiChatTrigger
                  entryPoint="nav"
                  variant="lime"
                  size="lg"
                  className="w-full justify-start gap-2 text-base font-semibold"
                  onClick={() => setMobileMenuOpen(false)}
                >
                  <Sparkles className="h-5 w-5" aria-hidden="true" />
                  Ask Klarone AI
                </AiChatTrigger>
                <Link
                  href="/compare"
                  className="text-base font-medium text-forest-700 hover:text-forest-950 px-3 py-3 rounded-full"
                  onClick={() => setMobileMenuOpen(false)}
                >
                  Compare
                </Link>
                <Link
                  href="/account"
                  className="inline-flex items-center gap-2 text-base font-medium text-forest-700 hover:text-forest-950 px-3 py-3 rounded-full"
                  onClick={() => setMobileMenuOpen(false)}
                >
                  <UserRound className="h-5 w-5" /> Account
                </Link>
              </nav>
              </SheetContent>
            </Sheet>
          </div>
        </div>
      </header>

      {/* Search Overlay */}
      <SearchOverlay
        isOpen={searchOverlayOpen}
        onClose={() => setSearchOverlayOpen(false)}
        query={searchQuery}
        onQueryChange={handleQueryChange}
        results={overlayResults}
        loading={overlayLoading}
        onSearch={handleSearch}
        inputRef={inputRef}
        onKeyDown={handleKeyDown}
      />
    </>
  );
}