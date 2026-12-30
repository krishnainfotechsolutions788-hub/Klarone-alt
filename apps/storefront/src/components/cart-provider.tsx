"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import type { CartResponse, CartView } from "@/lib/cart-types";
import { ApiClientError, apiRequest } from "@/lib/api-client";
import { trackClientEvent } from "@/lib/analytics-client";

interface AddItemOptions {
  quantity?: number;
  title?: string;
  pricePaise?: number;
  openDrawer?: boolean;
  /** AI attribution copied onto cart/order metadata (`AI_SPEC.md` §10.3). */
  aiSessionId?: string | null;
  aiTurnId?: string | null;
  productId?: string | null;
}

interface CartContextValue {
  cart: CartView | null;
  loading: boolean;
  busy: boolean;
  error: string | null;
  drawerOpen: boolean;
  setDrawerOpen: (open: boolean) => void;
  clearError: () => void;
  refresh: () => Promise<void>;
  addItem: (variantId: string, options?: AddItemOptions) => Promise<void>;
  updateItem: (lineId: string, quantity: number) => Promise<void>;
  removeItem: (lineId: string) => Promise<void>;
  applyPromoCode: (code: string) => Promise<void>;
  removePromoCode: (code: string) => Promise<void>;
  clearLocalCart: () => void;
  itemCount: number;
}

const CartContext = createContext<CartContextValue | null>(null);

export function CartProvider({ children }: { children: ReactNode }) {
  const [cart, setCart] = useState<CartView | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);

  const refresh = useCallback(async () => {
    try {
      const data = await apiRequest<CartResponse>("/api/cart", { method: "GET" });
      setCart(data.cart);
      setError(null);
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : "Your cart couldn't be loaded. Please refresh."
      );
    }
  }, []);

  useEffect(() => {
    let active = true;
    apiRequest<CartResponse>("/api/cart", { method: "GET" })
      .then((data) => {
        if (active) setCart(data.cart);
      })
      .catch((err) => {
        if (active) {
          setError(
            err instanceof ApiClientError
              ? err.message
              : "Your cart couldn't be loaded. Please refresh."
          );
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const clearError = useCallback(() => setError(null), []);

  const addItem = useCallback(
    async (variantId: string, options: AddItemOptions = {}) => {
      const quantity = options.quantity ?? 1;
      setBusy(true);
      setError(null);
      try {
        const data = await apiRequest<{ cart: CartView }>("/api/cart/items", {
          method: "POST",
          body: JSON.stringify({
            variant_id: variantId,
            quantity,
            ...(options.aiSessionId ? { ai_session_id: options.aiSessionId } : {}),
            ...(options.aiTurnId ? { ai_turn_id: options.aiTurnId } : {}),
            ...(options.productId ? { product_id: options.productId } : {}),
          }),
        });
        setCart(data.cart);
        if (options.openDrawer !== false) setDrawerOpen(true);
        trackClientEvent("add_to_cart", {
          variant_id: variantId,
          quantity,
          ...(options.title ? { item_name: options.title } : {}),
          ...(options.pricePaise ? { value: options.pricePaise / 100, currency: "INR" } : {}),
        });
      } catch (err) {
        const message =
          err instanceof ApiClientError
            ? err.message
            : "We couldn't add this item to your cart. Please try again.";
        setError(message);
        throw err instanceof Error ? err : new Error(message);
      } finally {
        setBusy(false);
      }
    },
    []
  );

  const updateItem = useCallback(async (lineId: string, quantity: number) => {
    setBusy(true);
    setError(null);
    try {
      const data = await apiRequest<{ cart: CartView }>(
        `/api/cart/items/${encodeURIComponent(lineId)}`,
        { method: "PATCH", body: JSON.stringify({ quantity }) }
      );
      setCart(data.cart);
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : "We couldn't update your cart. Please try again."
      );
    } finally {
      setBusy(false);
    }
  }, []);

  const removeItem = useCallback(async (lineId: string) => {
    setBusy(true);
    setError(null);
    try {
      const data = await apiRequest<{ cart: CartView }>(
        `/api/cart/items/${encodeURIComponent(lineId)}`,
        { method: "DELETE" }
      );
      setCart(data.cart);
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : "We couldn't remove that item. Please try again."
      );
    } finally {
      setBusy(false);
    }
  }, []);

  const applyPromoCode = useCallback(async (code: string) => {
    setBusy(true);
    try {
      const data = await apiRequest<{ cart: CartView }>("/api/cart/promotions", {
        method: "POST",
        body: JSON.stringify({ code }),
      });
      setCart(data.cart);
      setError(null);
    } catch (err) {
      throw err instanceof Error
        ? err
        : new Error("We couldn't apply that coupon code. Please try again.");
    } finally {
      setBusy(false);
    }
  }, []);

  const removePromoCode = useCallback(async (code: string) => {
    setBusy(true);
    try {
      const data = await apiRequest<{ cart: CartView }>("/api/cart/promotions", {
        method: "DELETE",
        body: JSON.stringify({ code }),
      });
      setCart(data.cart);
      setError(null);
    } catch (err) {
      throw err instanceof Error
        ? err
        : new Error("We couldn't remove that coupon code. Please try again.");
    } finally {
      setBusy(false);
    }
  }, []);

  const clearLocalCart = useCallback(() => {
    setCart(null);
    setError(null);
  }, []);

  const value = useMemo<CartContextValue>(
    () => ({
      cart,
      loading,
      busy,
      error,
      drawerOpen,
      setDrawerOpen,
      clearError,
      refresh,
      addItem,
      updateItem,
      removeItem,
      applyPromoCode,
      removePromoCode,
      clearLocalCart,
      itemCount: cart?.item_count ?? 0,
    }),
    [
      cart,
      loading,
      busy,
      error,
      drawerOpen,
      clearError,
      refresh,
      addItem,
      updateItem,
      removeItem,
      applyPromoCode,
      removePromoCode,
      clearLocalCart,
    ]
  );

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export function useCart(): CartContextValue {
  const ctx = useContext(CartContext);
  if (!ctx) {
    throw new Error("useCart must be used within a CartProvider");
  }
  return ctx;
}
