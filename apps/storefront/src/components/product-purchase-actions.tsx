"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, ShoppingBag, Truck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useCart } from "@/components/cart-provider";
import { ApiClientError } from "@/lib/api-client";

interface ProductPurchaseActionsProps {
  variantId: string | null;
  productTitle: string;
  pricePaise: number;
  inStock: boolean;
}

export function ProductPurchaseActions({
  variantId,
  productTitle,
  pricePaise,
  inStock,
}: ProductPurchaseActionsProps) {
  const router = useRouter();
  const { addItem, busy } = useCart();
  const [pendingAction, setPendingAction] = useState<"add" | "buy" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const disabled = !inStock || !variantId || busy || pendingAction !== null;

  async function handleAdd(goToCheckout: boolean) {
    if (!variantId) return;
    setError(null);
    setPendingAction(goToCheckout ? "buy" : "add");
    try {
      await addItem(variantId, {
        quantity: 1,
        title: productTitle,
        pricePaise,
        openDrawer: !goToCheckout,
      });
      if (goToCheckout) router.push("/checkout");
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : "We couldn't add this laptop to your cart. Please try again."
      );
    } finally {
      setPendingAction(null);
    }
  }

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-3 pt-2">
        <Button
          size="lg"
          className="flex-1 min-w-[200px]"
          disabled={disabled}
          onClick={() => void handleAdd(true)}
        >
          {pendingAction === "buy" ? (
            <Loader2 className="h-5 w-5 mr-2 animate-spin" />
          ) : (
            <Truck className="h-5 w-5 mr-2" />
          )}
          {inStock ? "Buy Now" : "Out of stock"}
        </Button>
        <Button
          variant="outline"
          size="lg"
          className="flex-1 min-w-[200px]"
          disabled={disabled}
          onClick={() => void handleAdd(false)}
        >
          {pendingAction === "add" ? (
            <Loader2 className="h-5 w-5 mr-2 animate-spin" />
          ) : (
            <ShoppingBag className="h-5 w-5 mr-2" />
          )}
          Add to Cart
        </Button>
      </div>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}
