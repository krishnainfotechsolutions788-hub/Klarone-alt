import "server-only";
import { inrToPaise, type ApiErrorCode, type CheckoutConfig } from "@klarone/shared";
import type { NextRequest, NextResponse } from "next/server";
import { backendRequest } from "./http";
import type { CartView, CartViewItem } from "@/lib/cart-types";

export const CART_COOKIE = "klarone_cart_id";
const CART_COOKIE_MAX_AGE = 60 * 60 * 24 * 30;

export interface MedusaCartItem {
  id: string;
  title?: string | null;
  product_title?: string | null;
  variant_title?: string | null;
  variant_id?: string | null;
  product_handle?: string | null;
  thumbnail?: string | null;
  quantity?: number | null;
  unit_price?: number | string | null;
  metadata?: Record<string, unknown> | null;
}

export interface MedusaCart {
  id: string;
  currency_code?: string | null;
  email?: string | null;
  total?: number | string | null;
  subtotal?: number | string | null;
  item_total?: number | string | null;
  discount_total?: number | string | null;
  shipping_total?: number | string | null;
  tax_total?: number | string | null;
  completed_at?: string | null;
  metadata?: Record<string, unknown> | null;
  items?: MedusaCartItem[] | null;
  promotions?: { id?: string | null; code?: string | null }[] | null;
}

export type CartMutationResult =
  | { ok: true; cart: MedusaCart }
  | { ok: false; status: number; message: string };

export function getCartId(req: NextRequest): string | null {
  const value = req.cookies.get(CART_COOKIE)?.value?.trim();
  return value ? value : null;
}

export function attachCartCookie(res: NextResponse, cartId: string): NextResponse {
  res.cookies.set(CART_COOKIE, cartId, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: CART_COOKIE_MAX_AGE,
  });
  return res;
}

export function clearCartCookie(res: NextResponse): NextResponse {
  res.cookies.set(CART_COOKIE, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 0,
  });
  return res;
}

function isCodFeeItem(item: MedusaCartItem): boolean {
  if (item.metadata?.klarone_line === "cod_fee") return true;
  return item.title === "COD Fee";
}

function parseCart(data: unknown): MedusaCart | null {
  if (!data || typeof data !== "object") return null;
  const cart = (data as { cart?: unknown }).cart;
  if (!cart || typeof cart !== "object") return null;
  return cart as MedusaCart;
}

/** Returns `null` when the cart does not exist (or has been removed). */
export async function fetchStoreCart(cartId: string): Promise<MedusaCart | null> {
  const res = await backendRequest(`/store/carts/${encodeURIComponent(cartId)}`, {
    method: "GET",
  });
  if (res.status === 404) return null;
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`Medusa cart fetch failed (${res.status}): ${text}`);
  }
  return parseCart(await res.json());
}

export async function getCheckoutConfigServer(): Promise<CheckoutConfig> {
  const res = await backendRequest("/store/checkout/config", { internal: true });
  if (!res.ok) {
    throw new Error(`Checkout config failed (${res.status})`);
  }
  return (await res.json()) as CheckoutConfig;
}

export async function createStoreCart(): Promise<MedusaCart> {
  const config = await getCheckoutConfigServer();
  const result = await cartRequest("POST", "/store/carts", {
    region_id: config.region_id,
  });
  if (!result.ok) {
    throw new Error(result.message);
  }
  return result.cart;
}

/**
 * Links a cart to the signed-in customer so orders completed from it carry
 * `customer_id` and show up under the account. Best-effort: a failed link
 * never blocks adding to the cart.
 */
export async function attachCartToCustomer(cartId: string, token: string): Promise<void> {
  try {
    const res = await backendRequest(`/store/carts/${encodeURIComponent(cartId)}/customer`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` },
      body: {},
    });
    if (!res.ok && res.status !== 401 && res.status !== 404) {
      console.warn(`[cart] customer attach failed (${res.status})`);
    }
  } catch (error) {
    console.warn("[cart] customer attach failed", error);
  }
}

export async function cartRequest(
  method: string,
  path: string,
  body?: unknown
): Promise<CartMutationResult> {
  try {
    const res = await backendRequest(path, {
      method,
      body: body !== undefined ? body : undefined,
    });
    const text = await res.text();
    let data: unknown = null;
    if (text) {
      try {
        data = JSON.parse(text);
      } catch {
        data = null;
      }
    }
    if (!res.ok) {
      const upstreamMessage =
        data && typeof data === "object"
          ? (data as { message?: unknown }).message
          : undefined;
      return {
        ok: false,
        status: res.status,
        message:
          typeof upstreamMessage === "string" && upstreamMessage.trim()
            ? upstreamMessage
            : "We couldn't update your cart. Please try again.",
      };
    }
    const cart = parseCart(data);
    if (cart) {
      return { ok: true, cart };
    }
    // Medusa's line-item DELETE returns `{ id, object, deleted, parent }`
    // rather than `{ cart }`; re-fetch the cart so callers always get a
    // normalized cart view.
    const cartPathMatch = path.match(/^\/store\/carts\/([^/]+)(?:\/|$)/);
    if (cartPathMatch) {
      try {
        const refreshed = await fetchStoreCart(decodeURIComponent(cartPathMatch[1]));
        if (refreshed) return { ok: true, cart: refreshed };
      } catch (error) {
        console.error("[cart] refresh after mutation failed", error);
      }
    }
    return {
      ok: false,
      status: 502,
      message: "Cart service returned an unexpected response.",
    };
  } catch (error) {
    console.error("[cart] Medusa request failed", error);
    return {
      ok: false,
      status: 503,
      message: "Cart service is temporarily unavailable. Please try again.",
    };
  }
}

export function normalizeCart(cart: MedusaCart): CartView {
  const rawItems = Array.isArray(cart.items) ? cart.items : [];
  const items: CartViewItem[] = rawItems
    .filter((item) => !isCodFeeItem(item))
    .map((item) => {
      const quantity = Math.max(0, Number(item.quantity) || 0);
      const unitPricePaise = inrToPaise(item.unit_price ?? 0);
      return {
        id: String(item.id),
        title: String(item.title ?? item.product_title ?? "Item"),
        variant_title: item.variant_title ? String(item.variant_title) : null,
        variant_id: item.variant_id ? String(item.variant_id) : null,
        product_handle: item.product_handle ? String(item.product_handle) : null,
        thumbnail: item.thumbnail ? String(item.thumbnail) : null,
        quantity,
        unit_price_paise: unitPricePaise,
        total_paise: unitPricePaise * quantity,
      };
    });

  const grandTotalPaise = inrToPaise(cart.total ?? 0);
  const discountPaise = inrToPaise(cart.discount_total ?? 0);
  const shippingPaise = inrToPaise(cart.shipping_total ?? 0);
  const taxPaise = inrToPaise(cart.tax_total ?? 0);
  // Medusa's item_total is net of discounts; the storefront displays the
  // pre-discount item total and subtracts `discount_paise` so every breakdown
  // line adds up (matches the backend checkout snapshot calculation).
  const itemTotalPaise = Math.max(
    0,
    grandTotalPaise + discountPaise - shippingPaise - taxPaise
  );

  return {
    id: String(cart.id),
    items,
    item_count: items.reduce((sum, item) => sum + item.quantity, 0),
    currency_code: String(cart.currency_code ?? "inr"),
    item_total_paise: itemTotalPaise,
    discount_paise: discountPaise,
    shipping_paise: shippingPaise,
    tax_paise: taxPaise,
    grand_total_paise: grandTotalPaise,
    email: cart.email ? String(cart.email) : null,
    promo_codes: (Array.isArray(cart.promotions) ? cart.promotions : [])
      .map((promotion) => (promotion?.code ? String(promotion.code) : ""))
      .filter(Boolean),
  };
}

export function mapCartErrorStatus(status: number): ApiErrorCode {
  if (status === 404) return "NOT_FOUND";
  if (status === 409) return "CONFLICT";
  if (status === 400 || status === 422) return "UNPROCESSABLE";
  return "SERVICE_UNAVAILABLE";
}
