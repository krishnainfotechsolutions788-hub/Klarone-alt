"use client";

import Image from "next/image";
import Link from "next/link";
import { Minus, Plus, ShoppingBag, Trash2 } from "lucide-react";
import { formatInr } from "@klarone/shared";
import type { CartViewItem } from "@/lib/cart-types";
import { useCart } from "@/components/cart-provider";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

interface CartItemRowProps {
  item: CartViewItem;
  compact?: boolean;
  onNavigate?: () => void;
}

export function CartItemRow({ item, compact = false, onNavigate }: CartItemRowProps) {
  const { busy, updateItem, removeItem } = useCart();

  return (
    <div
      className={cn(
        "flex gap-3",
        compact ? "py-3 border-b border-border last:border-b-0" : "py-5 border-b border-border last:border-b-0"
      )}
    >
      <div
        className={cn(
          "relative shrink-0 overflow-hidden rounded-xl border border-sage-200 bg-sage-100",
          compact ? "h-16 w-20" : "h-24 w-32"
        )}
      >
        {item.thumbnail ? (
          <Image
            src={item.thumbnail}
            alt={item.title}
            fill
            sizes={compact ? "80px" : "128px"}
            className="object-contain p-1.5"
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center text-forest-500">
            <ShoppingBag className="h-6 w-6" />
          </div>
        )}
      </div>

      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            {item.product_handle ? (
              <Link
                href={`/products/${item.product_handle}`}
                onClick={onNavigate}
                className="line-clamp-2 text-sm font-medium text-forest-950 hover:underline"
              >
                {item.title}
              </Link>
            ) : (
              <p className="line-clamp-2 text-sm font-medium text-forest-950">{item.title}</p>
            )}
            {item.variant_title && (
              <p className="mt-0.5 text-xs text-forest-600">{item.variant_title}</p>
            )}
          </div>
          <button
            type="button"
            onClick={() => void removeItem(item.id)}
            disabled={busy}
            className="rounded-full p-1.5 text-forest-500 transition-colors hover:bg-destructive/10 hover:text-destructive disabled:opacity-50"
            aria-label={`Remove ${item.title} from cart`}
          >
            <Trash2 className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-auto flex items-end justify-between gap-2 pt-2">
          <div className="inline-flex items-center rounded-full border border-border bg-background">
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              disabled={busy || item.quantity <= 1}
              onClick={() => void updateItem(item.id, item.quantity - 1)}
              aria-label={`Decrease quantity of ${item.title}`}
            >
              <Minus className="h-3 w-3" />
            </Button>
            <span className="w-7 text-center text-sm font-medium" aria-live="polite">
              {item.quantity}
            </span>
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              disabled={busy || item.quantity >= 10}
              onClick={() => void updateItem(item.id, item.quantity + 1)}
              aria-label={`Increase quantity of ${item.title}`}
            >
              <Plus className="h-3 w-3" />
            </Button>
          </div>

          <div className="text-right">
            <p className="text-sm font-semibold text-forest-950">
              {formatInr(item.total_paise)}
            </p>
            {item.quantity > 1 && (
              <p className="text-xs text-forest-500">
                {formatInr(item.unit_price_paise)} each
              </p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
