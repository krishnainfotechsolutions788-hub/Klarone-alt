"use client";

import Link from "next/link";
import { ShoppingBag, X } from "lucide-react";
import { formatInr } from "@klarone/shared";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { useCart } from "@/components/cart-provider";
import { CartItemRow } from "@/components/cart-item-row";

export function CartSheet() {
  const { cart, drawerOpen, setDrawerOpen, error, clearError, loading } = useCart();
  const items = cart?.items ?? [];

  return (
    <Sheet open={drawerOpen} onOpenChange={setDrawerOpen}>
      <SheetContent
        showDefaultHeader={false}
        className="flex w-full max-w-md flex-col p-0 sm:max-w-md"
      >
        <SheetHeader className="flex flex-row items-center justify-between space-y-0 border-b border-border px-5 py-4">
          <div>
            <SheetTitle className="font-heading text-lg text-forest-950">
              Your cart {cart && cart.item_count > 0 ? `(${cart.item_count})` : ""}
            </SheetTitle>
            <SheetDescription className="text-xs text-forest-600">
              Reserved once you place your order.
            </SheetDescription>
          </div>
          <button
            type="button"
            onClick={() => setDrawerOpen(false)}
            className="rounded-full p-1.5 text-forest-600 transition-colors hover:bg-muted hover:text-forest-950"
            aria-label="Close cart"
          >
            <X className="h-5 w-5" />
          </button>
        </SheetHeader>

        {error && (
          <div className="mx-5 mt-3 flex items-start justify-between gap-2 rounded-xl border border-destructive/30 bg-destructive/5 px-3 py-2 text-xs text-destructive">
            <span>{error}</span>
            <button type="button" onClick={clearError} className="font-medium underline">
              Dismiss
            </button>
          </div>
        )}

        <div className="flex-1 overflow-y-auto px-5">
          {loading ? (
            <div className="space-y-4 py-6">
              {[0, 1].map((i) => (
                <div key={i} className="flex animate-pulse gap-3">
                  <div className="h-16 w-20 rounded-xl bg-sage-100" />
                  <div className="flex-1 space-y-2 py-1">
                    <div className="h-3 w-3/4 rounded bg-sage-100" />
                    <div className="h-3 w-1/3 rounded bg-sage-100" />
                  </div>
                </div>
              ))}
            </div>
          ) : items.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-16 text-center">
              <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-sage-100 text-forest-700">
                <ShoppingBag className="h-6 w-6" />
              </div>
              <p className="font-heading text-lg font-semibold text-forest-950">
                Your cart is empty
              </p>
              <p className="mt-1 max-w-xs text-sm text-forest-600">
                Find a refurbished laptop that fits how you actually work, study, or play.
              </p>
              <Button asChild className="mt-5">
                <Link href="/laptops" onClick={() => setDrawerOpen(false)}>
                  Browse laptops
                </Link>
              </Button>
            </div>
          ) : (
            items.map((item) => (
              <CartItemRow
                key={item.id}
                item={item}
                compact
                onNavigate={() => setDrawerOpen(false)}
              />
            ))
          )}
        </div>

        {items.length > 0 && cart && (
          <div className="border-t border-border bg-cream-50 px-5 py-4">
            <div className="mb-3 flex items-center justify-between text-sm">
              <span className="text-forest-700">Subtotal</span>
              <span className="font-semibold text-forest-950">
                {formatInr(cart.item_total_paise - cart.discount_paise)}
              </span>
            </div>
            <p className="mb-3 text-xs text-forest-600">
              GST included. Delivery and COD fee (if chosen) are shown at checkout.
            </p>
            <div className="grid grid-cols-2 gap-2">
              <Button asChild variant="outline">
                <Link href="/cart" onClick={() => setDrawerOpen(false)}>
                  View cart
                </Link>
              </Button>
              <Button asChild>
                <Link href="/checkout" onClick={() => setDrawerOpen(false)}>
                  Checkout
                </Link>
              </Button>
            </div>
          </div>
        )}
      </SheetContent>
    </Sheet>
  );
}
