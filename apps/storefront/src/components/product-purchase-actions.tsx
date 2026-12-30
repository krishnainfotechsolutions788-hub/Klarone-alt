"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, ShoppingBag, Truck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useCart } from "@/components/cart-provider";
import { ApiClientError } from "@/lib/api-client";
import { trackClientEvent } from "@/lib/analytics-client";
import { readAiAttribution, sendAiOutcome } from "@/lib/ai/client";

interface ProductPurchaseActionsProps {
  variantId: string | null;
  productId: string;
  productTitle: string;
  pricePaise: number;
  inStock: boolean;
}

export function ProductPurchaseActions({
  variantId,
  productId,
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
      // If the shopper opened this PDP from an AI recommendation card, carry
      // the session/turn onto the cart for add-to-cart + purchase attribution.
      const attribution = readAiAttribution(productId);
      await addItem(variantId, {
        quantity: 1,
        title: productTitle,
        pricePaise,
        openDrawer: !goToCheckout,
        aiSessionId: attribution?.ai_session_id ?? null,
        aiTurnId: attribution?.ai_turn_id ?? null,
        productId: attribution?.product_id ?? null,
      });
      if (attribution) {
        sendAiOutcome({
          session_id: attribution.ai_session_id,
          turn_id: attribution.ai_turn_id,
          product_id: attribution.product_id,
          event_type: "add_to_cart",
          metadata: { source: "pdp" },
        });
        trackClientEvent("ai_add_to_cart", {
          product_id: attribution.product_id,
          source: "pdp",
          price_paise: pricePaise,
        });
      }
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
