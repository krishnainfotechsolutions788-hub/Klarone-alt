/** Normalized cart view returned by the storefront BFF to the browser. */
export interface CartViewItem {
  id: string;
  title: string;
  variant_title: string | null;
  variant_id: string | null;
  product_handle: string | null;
  thumbnail: string | null;
  quantity: number;
  unit_price_paise: number;
  total_paise: number;
}

export interface CartView {
  id: string;
  items: CartViewItem[];
  item_count: number;
  currency_code: string;
  item_total_paise: number;
  discount_paise: number;
  shipping_paise: number;
  tax_paise: number;
  grand_total_paise: number;
  email: string | null;
  promo_codes: string[];
}

export interface CartResponse {
  cart: CartView | null;
}
