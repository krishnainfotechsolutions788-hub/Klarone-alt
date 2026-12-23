"use client";
import Link from "next/link";
import { useState } from "react";
import { Sheet, SheetContent, SheetTrigger } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { Menu, ShoppingBag, Search } from "lucide-react";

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

  return (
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
          <Link href="/recommend" className="hidden sm:flex sm:items-center gap-1.5 text-sm font-medium text-forest-700 hover:text-forest-950">
            <Search className="h-4 w-4" />
            AI Recommend
          </Link>
          <Link href="/compare" className="text-sm font-medium text-forest-700 hover:text-forest-950 px-3 py-2 rounded-full">
            Compare
          </Link>
          <Link href="/cart" className="relative p-2 text-forest-700 hover:text-forest-950 rounded-full">
            <ShoppingBag className="h-5 w-5" />
            <span className="absolute -top-1 -right-1 flex h-5 w-5 items-center justify-center rounded-full bg-lime-400 text-xs font-bold text-forest-950">
              0
            </span>
          </Link>
        </div>

        {/* Mobile menu trigger */}
        <Sheet open={mobileMenuOpen} onOpenChange={setMobileMenuOpen}>
          <SheetTrigger asChild>
            <Button variant="ghost" size="icon" className="md:hidden" aria-label="Open menu">
              <Menu className="h-6 w-6" />
            </Button>
          </SheetTrigger>
          <SheetContent className="p-0">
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
              <Link
                href="/recommend"
                className="flex items-center gap-2 text-base font-medium text-forest-700 hover:text-forest-950 px-3 py-3 rounded-full"
                onClick={() => setMobileMenuOpen(false)}
              >
                <Search className="h-5 w-5" />
                AI Recommend
              </Link>
              <Link
                href="/compare"
                className="text-base font-medium text-forest-700 hover:text-forest-950 px-3 py-3 rounded-full"
                onClick={() => setMobileMenuOpen(false)}
              >
                Compare
              </Link>
            </nav>
          </SheetContent>
        </Sheet>
      </div>
    </header>
  );
}