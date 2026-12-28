"use client";

import Link from "next/link";
import { ArrowLeft, ShieldCheck, ShoppingBag, Truck } from "lucide-react";
import { formatInr } from "@klarone/shared";
import { useCart } from "@/components/cart-provider";
import { CartItemRow } from "@/components/cart-item-row";
import { PromoCodeForm } from "@/components/promo-code-form";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";

export function CartPageClient() {
  const { cart, loading, error, clearError, refresh } = useCart();
  const items = cart?.items ?? [];

  if (loading) {
    return (
      <div className="mx-auto max-w-4xl">
        <div className="mb-6 h-8 w-48 animate-pulse rounded-full bg-sage-100" />
        <div className="grid gap-8 lg:grid-cols-[1fr_340px]">
          <div className="space-y-4">
            {[0, 1].map((i) => (
              <div key={i} className="flex animate-pulse gap-4 rounded-2xl border border-border bg-white p-4">
                <div className="h-24 w-32 rounded-xl bg-sage-100" />
                <div className="flex-1 space-y-3 py-1">
                  <div className="h-4 w-3/4 rounded bg-sage-100" />
                  <div className="h-3 w-1/3 rounded bg-sage-100" />
                  <div className="h-4 w-24 rounded bg-sage-100" />
                </div>
              </div>
            ))}
          </div>
          <div className="h-72 animate-pulse rounded-2xl bg-sage-100" />
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-5xl">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-heading text-3xl font-bold text-forest-950">Your cart</h1>
          <p className="mt-1 text-sm text-forest-600">
            {items.length > 0
              ? `${cart?.item_count ?? items.length} item${(cart?.item_count ?? items.length) === 1 ? "" : "s"} ready for checkout`
              : "Nothing here yet — let's find your next laptop."}
          </p>
        </div>
        <Link
          href="/laptops"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-forest-700 hover:text-forest-950"
        >
          <ArrowLeft className="h-4 w-4" />
          Continue shopping
        </Link>
      </div>

      {error && (
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm text-destructive">
          <span>{error}</span>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => {
                clearError();
                void refresh();
              }}
              className="font-medium underline"
            >
              Retry
            </button>
            <button type="button" onClick={clearError} className="font-medium underline">
              Dismiss
            </button>
          </div>
        </div>
      )}

      {items.length === 0 ? (
        <Card className="mx-auto max-w-xl">
          <CardContent className="flex flex-col items-center px-6 py-14 text-center">
            <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-sage-100 text-forest-700">
              <ShoppingBag className="h-7 w-7" />
            </div>
            <h2 className="font-heading text-xl font-semibold text-forest-950">
              Your cart is empty
            </h2>
            <p className="mt-2 max-w-sm text-sm text-forest-600">
              Every Klarone laptop is tested, graded, and backed by a written warranty.
              Browse in-stock units and pick one that fits how you&apos;ll use it.
            </p>
            <Button asChild className="mt-6">
              <Link href="/laptops">Browse laptops</Link>
            </Button>
          </CardContent>
        </Card>
      ) : (
        <div className="grid items-start gap-8 lg:grid-cols-[1fr_340px]">
          <div>
            <Card>
              <CardContent className="p-5 sm:p-6">
                {items.map((item) => (
                  <CartItemRow key={item.id} item={item} />
                ))}
              </CardContent>
            </Card>

            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <div className="flex items-start gap-3 rounded-xl border border-sage-200 bg-white p-3">
                <Truck className="h-5 w-5 shrink-0 text-forest-600" />
                <div>
                  <p className="text-sm font-medium text-forest-950">Free delivery across India</p>
                  <p className="text-xs text-forest-600">
                    Delivery estimate is shown after you enter your pincode.
                  </p>
                </div>
              </div>
              <div className="flex items-start gap-3 rounded-xl border border-sage-200 bg-white p-3">
                <ShieldCheck className="h-5 w-5 shrink-0 text-forest-600" />
                <div>
                  <p className="text-sm font-medium text-forest-950">Written warranty on every unit</p>
                  <p className="text-xs text-forest-600">
                    7-day easy returns if it isn&apos;t right for you.
                  </p>
                </div>
              </div>
            </div>
          </div>

          <Card className="lg:sticky lg:top-20">
            <CardContent className="p-5 sm:p-6">
              <h2 className="font-heading text-lg font-semibold text-forest-950">
                Order summary
              </h2>
              <PromoCodeForm className="mt-4" />
              <dl className="mt-4 space-y-3 text-sm">
                <div className="flex justify-between">
                  <dt className="text-forest-700">Item total</dt>
                  <dd className="font-medium text-forest-950">
                    {formatInr(cart?.item_total_paise ?? 0)}
                  </dd>
                </div>
                {(cart?.discount_paise ?? 0) > 0 && (
                  <div className="flex justify-between text-forest-700">
                    <dt>Discount</dt>
                    <dd className="font-medium text-forest-950">
                      −{formatInr(cart?.discount_paise ?? 0)}
                    </dd>
                  </div>
                )}
                <div className="flex justify-between">
                  <dt className="text-forest-700">Delivery</dt>
                  <dd className="font-medium text-forest-950">
                    {(cart?.shipping_paise ?? 0) === 0
                      ? "Free"
                      : formatInr(cart?.shipping_paise ?? 0)}
                  </dd>
                </div>
                <div className="flex justify-between border-t border-border pt-3 text-base">
                  <dt className="font-semibold text-forest-950">Total</dt>
                  <dd className="font-heading font-bold text-forest-950">
                    {formatInr(cart?.grand_total_paise ?? 0)}
                  </dd>
                </div>
              </dl>
              <p className="mt-2 text-xs text-forest-600">
                Prices include GST. COD fee, if you choose Cash on Delivery, is shown before you place the order.
              </p>
              <Button asChild size="lg" className="mt-5 w-full">
                <Link href="/checkout">Proceed to checkout</Link>
              </Button>
              <div className="mt-3 flex items-center justify-center gap-1.5 text-xs text-forest-600">
                <ShieldCheck className="h-3.5 w-3.5" />
                Secure UPI, card, netbanking or COD
              </div>
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
