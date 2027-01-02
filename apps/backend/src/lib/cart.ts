import {
  ContainerRegistrationKeys,
  Modules,
  getVariantAvailability,
} from "@medusajs/framework/utils";
import type { MedusaContainer } from "@medusajs/framework/types";
import {
  addShippingMethodToCartWorkflow,
  createPaymentCollectionForCartWorkflow,
  createPaymentSessionsWorkflow,
  deleteLineItemsWorkflow,
  addToCartWorkflow,
  listShippingOptionsForCartWorkflow,
  updateCartWorkflow,
} from "@medusajs/medusa/core-flows";
import {
  checkoutTotals,
  inrToPaise,
  type CheckoutAddress,
  type CheckoutTotals,
  type PaymentMethod,
} from "@klarone/shared";
import { CheckoutError } from "./api";

export const COD_FEE_LINE_MARKER = "cod_fee";

export interface CartLine {
  id: string;
  title: string;
  variant_id: string | null;
  product_id: string | null;
  quantity: number;
  unit_price_paise: number;
  total_paise: number;
  thumbnail: string | null;
  requires_shipping: boolean;
  is_custom_price: boolean;
  metadata: Record<string, unknown> | null;
}

export interface CartSnapshot {
  id: string;
  email: string | null;
  completed_at: string | null;
  region_id: string;
  sales_channel_id: string | null;
  currency_code: string;
  items: CartLine[];
  shipping_methods: { id: string; shipping_option_id: string | null; amount_paise: number }[];
  raw: any;
  cod_fee_paise: number;
  item_total_paise: number;
  discount_paise: number;
  shipping_paise: number;
  tax_paise: number;
  grand_total_paise: number;
}

const CART_FIELDS = [
  "id",
  "currency_code",
  "email",
  "region_id",
  "sales_channel_id",
  "completed_at",
  "total",
  "subtotal",
  "tax_total",
  "discount_total",
  "item_total",
  "item_subtotal",
  "shipping_total",
  "metadata",
  "items.id",
  "items.title",
  "items.thumbnail",
  "items.variant_id",
  "items.product_id",
  "items.product_title",
  "items.variant_title",
  "items.quantity",
  "items.unit_price",
  "items.total",
  "items.subtotal",
  "items.requires_shipping",
  "items.is_custom_price",
  "items.metadata",
  "shipping_methods.id",
  "shipping_methods.shipping_option_id",
  "shipping_methods.amount",
  "shipping_address.id",
  "shipping_address.first_name",
  "shipping_address.last_name",
  "shipping_address.address_1",
  "shipping_address.address_2",
  "shipping_address.city",
  "shipping_address.province",
  "shipping_address.postal_code",
  "shipping_address.country_code",
  "shipping_address.phone",
  "billing_address.id",
];

export function isCodFeeLine(item: { metadata?: Record<string, unknown> | null; title?: string; is_custom_price?: boolean }): boolean {
  const marker = item.metadata?.klarone_line;
  if (marker === COD_FEE_LINE_MARKER) return true;
  return Boolean(item.is_custom_price) && item.title === "COD Fee";
}

export async function retrieveCartSnapshot(
  container: MedusaContainer,
  cartId: string
): Promise<CartSnapshot> {
  const query: any = container.resolve(ContainerRegistrationKeys.QUERY);
  const { data } = await query.graph({
    entity: "cart",
    fields: CART_FIELDS,
    filters: { id: cartId },
  });
  const cart = data?.[0];
  if (!cart) {
    throw new CheckoutError("NOT_FOUND", "Cart not found. Please add items to your cart again.");
  }
  const rawItems = Array.isArray(cart.items) ? cart.items : [];
  const items: CartLine[] = rawItems.map((item: any) => ({
    id: String(item.id),
    title: String(item.title ?? item.product_title ?? "Item"),
    variant_id: item.variant_id ? String(item.variant_id) : null,
    product_id: item.product_id ? String(item.product_id) : null,
    quantity: Number(item.quantity) || 0,
    unit_price_paise: inrToPaise(item.unit_price),
    total_paise: inrToPaise(item.total ?? item.subtotal),
    thumbnail: item.thumbnail ? String(item.thumbnail) : null,
    requires_shipping: item.requires_shipping !== false,
    is_custom_price: Boolean(item.is_custom_price),
    metadata: (item.metadata as Record<string, unknown> | null) ?? null,
  }));
  const codFeePaise = items
    .filter((item) => isCodFeeLine({ ...item, metadata: item.metadata }))
    .reduce((sum, item) => sum + item.total_paise, 0);
  const grandTotalPaise = inrToPaise(cart.total);
  const discountPaise = inrToPaise(cart.discount_total);
  const shippingPaise = inrToPaise(cart.shipping_total);
  const taxPaise = inrToPaise(cart.tax_total);
  // Derive item total from the grand total so the displayed breakdown always
  // adds up exactly (prices are GST-inclusive; tax_total is typically 0).
  const itemTotalPaise = Math.max(
    0,
    grandTotalPaise + discountPaise - shippingPaise - codFeePaise - taxPaise
  );

  return {
    id: String(cart.id),
    email: cart.email ?? null,
    completed_at: cart.completed_at ?? null,
    region_id: String(cart.region_id),
    sales_channel_id: cart.sales_channel_id ? String(cart.sales_channel_id) : null,
    currency_code: String(cart.currency_code ?? "inr"),
    items,
    shipping_methods: (cart.shipping_methods ?? []).map((method: any) => ({
      id: String(method.id),
      shipping_option_id: method.shipping_option_id
        ? String(method.shipping_option_id)
        : null,
      amount_paise: inrToPaise(method.amount),
    })),
    raw: cart,
    cod_fee_paise: codFeePaise,
    item_total_paise: itemTotalPaise,
    discount_paise: discountPaise,
    shipping_paise: shippingPaise,
    tax_paise: taxPaise,
    grand_total_paise: grandTotalPaise,
  };
}

export function realItems(cart: CartSnapshot): CartLine[] {
  return cart.items.filter((item) => !isCodFeeLine({ ...item, metadata: item.metadata }));
}

export function totalsForCart(cart: CartSnapshot, paymentMethod: PaymentMethod): CheckoutTotals {
  return checkoutTotals({
    item_total_paise: cart.item_total_paise,
    discount_paise: cart.discount_paise,
    shipping_paise: cart.shipping_paise,
    cod_fee_paise: cart.cod_fee_paise,
    payment_method: paymentMethod,
  });
}

/**
 * Re-checks live price/stock/variant availability before money moves
 * (`PAYMENT_SPEC.md` §5 step 1, §6.5). Never silently reprices: callers decide
 * based on the snapshot they recorded at session/attempt creation.
 */
export async function revalidateCartForCheckout(
  container: MedusaContainer,
  cart: CartSnapshot
): Promise<void> {
  if (cart.completed_at) {
    throw new CheckoutError("CONFLICT", "This cart has already been completed.");
  }
  const lines = realItems(cart);
  if (lines.length === 0) {
    throw new CheckoutError("UNPROCESSABLE", "Your cart is empty.", {
      reason: "cart_empty",
    });
  }
  const variantIds = Array.from(
    new Set(lines.map((line) => line.variant_id).filter((id): id is string => Boolean(id)))
  );
  if (variantIds.length !== lines.length) {
    throw new CheckoutError(
      "UNPROCESSABLE",
      "An item in your cart is no longer available.",
      { reason: "out_of_stock" }
    );
  }
  const query: any = container.resolve(ContainerRegistrationKeys.QUERY);
  const productIds = Array.from(
    new Set(lines.map((line) => line.product_id).filter((id): id is string => Boolean(id)))
  );
  if (productIds.length > 0) {
    const { data: products } = await query.graph({
      entity: "product",
      fields: ["id", "status", "metadata"],
      filters: { id: productIds },
    });
    const productById = new Map<string, any>(
      (products ?? []).map((product: any) => [String(product.id), product])
    );
    for (const line of lines) {
      const product = line.product_id ? productById.get(line.product_id) : null;
      if (!product || product.status === "draft") {
        throw new CheckoutError(
          "UNPROCESSABLE",
          "An item in your cart is no longer available.",
          { reason: "out_of_stock", item: line.title }
        );
      }
      if (product.metadata?.cod_ineligible === true && line.metadata?.cod_ineligible === true) {
        // eligibility handled by serviceability; stock check continues
      }
    }
  }
  const channelService: any = container.resolve(Modules.SALES_CHANNEL);
  const channels = cart.sales_channel_id
    ? []
    : await channelService.listSalesChannels({});
  const salesChannelId = cart.sales_channel_id ?? channels[0]?.id;
  if (!salesChannelId) {
    throw new CheckoutError("SERVICE_UNAVAILABLE", "Store sales channel is not configured.");
  }
  const availability = (await getVariantAvailability(query, {
    variant_ids: variantIds,
    sales_channel_id: salesChannelId,
  })) as Record<string, { availability?: number | null }>;
  for (const line of lines) {
    const available = Number(availability[line.variant_id as string]?.availability ?? 0);
    if (available < line.quantity) {
      throw new CheckoutError(
        "UNPROCESSABLE",
        available <= 0
          ? `${line.title} is out of stock.`
          : `Only ${available} unit(s) of ${line.title} are available.`,
        { reason: "out_of_stock", item: line.title, available }
      );
    }
  }
}

function splitFullName(fullName: string): { first_name: string; last_name: string } {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  if (parts.length <= 1) return { first_name: parts[0] ?? "Customer", last_name: "." };
  return { first_name: parts[0], last_name: parts.slice(1).join(" ") };
}

export function medusaAddressFromCheckout(address: CheckoutAddress) {
  const name = splitFullName(address.full_name);
  const address2 = [address.address_line2, address.landmark]
    .map((part) => (part ?? "").trim())
    .filter(Boolean)
    .join(", ");
  return {
    first_name: name.first_name,
    last_name: name.last_name,
    address_1: address.address_line1.trim(),
    address_2: address2 || undefined,
    city: address.city.trim(),
    province: address.state.trim(),
    postal_code: address.pincode.trim(),
    country_code: "in",
    phone: address.phone,
  };
}

export async function ensureShippingMethod(
  container: MedusaContainer,
  cartId: string
): Promise<void> {
  const snapshot = await retrieveCartSnapshot(container, cartId);
  if (snapshot.shipping_methods.length > 0) return;
  const { result: optionsResult } = await listShippingOptionsForCartWorkflow(
    container
  ).run({ input: { cart_id: cartId } });
  const shippingOption = Array.isArray(optionsResult) ? optionsResult[0] : null;
  if (!shippingOption?.id) {
    throw new CheckoutError(
      "UNPROCESSABLE",
      "Delivery is not available for this address.",
      { reason: "no_shipping_option" }
    );
  }
  await addShippingMethodToCartWorkflow(container).run({
    input: { cart_id: cartId, options: [{ id: shippingOption.id }] },
  });
}

export async function normalizeCartBeforePayment(
  container: MedusaContainer,
  cartId: string,
  options: {
    address: CheckoutAddress;
    email: string;
    phone: string;
  }
): Promise<void> {
  const medusaAddress = medusaAddressFromCheckout(options.address);
  await updateCartWorkflow(container).run({
    input: {
      id: cartId,
      email: options.email,
      shipping_address: medusaAddress,
      billing_address: medusaAddress,
    },
  });
  await ensureShippingMethod(container, cartId);
}

export async function removeCodFeeLines(
  container: MedusaContainer,
  cart: CartSnapshot
): Promise<void> {
  const ids = cart.items.filter(isCodFeeLine).map((item) => item.id);
  if (ids.length > 0) {
    await deleteLineItemsWorkflow(container).run({
      input: { cart_id: cart.id, ids },
    });
  }
}

export async function addCodFeeLine(
  container: MedusaContainer,
  cartId: string,
  feePaise: number
): Promise<void> {
  if (feePaise <= 0) return;
  await addToCartWorkflow(container).run({
    input: {
      cart_id: cartId,
      items: [
        {
          title: "COD Fee",
          quantity: 1,
          unit_price: feePaise / 100,
          requires_shipping: false,
          is_discountable: false,
          is_tax_inclusive: true,
          metadata: { klarone_line: COD_FEE_LINE_MARKER },
        },
      ],
    },
  });
}

/**
 * Completes a cart into an order using Medusa's system payment provider
 * (`pp_system_default`). Callers must only invoke this after the real payment
 * is verified (prepaid) or COD eligibility is confirmed.
 */
export async function placeMedusaOrderFromCart(
  container: MedusaContainer,
  cartId: string
): Promise<string> {
  const paymentCollection = await createPaymentCollectionForCartWorkflow(
    container
  ).run({ input: { cart_id: cartId } });
  const collectionId = (paymentCollection as any)?.result?.id ??
    (paymentCollection as any)?.id;
  if (!collectionId) {
    throw new CheckoutError("INTERNAL_ERROR", "Could not create payment collection.");
  }
  await createPaymentSessionsWorkflow(container).run({
    input: {
      payment_collection_id: collectionId,
      provider_id: "pp_system_default",
    },
  });
  const { completeCartWorkflow } = await import("@medusajs/medusa/core-flows");
  const { result } = await completeCartWorkflow(container).run({
    input: { id: cartId },
  });
  const orderId = (result as any)?.id;
  if (!orderId) {
    throw new CheckoutError("INTERNAL_ERROR", "Could not place the order.");
  }
  return String(orderId);
}

/** Lightweight order summary used by email/lookup helpers. */
export async function retrieveOrderGraph(
  container: MedusaContainer,
  orderId: string
): Promise<any | null> {
  const query: any = container.resolve(ContainerRegistrationKeys.QUERY);
  const { data } = await query.graph({
    entity: "order",
    fields: [
      "id",
      "display_id",
      "status",
      "email",
      "currency_code",
      "created_at",
      "total",
      "subtotal",
      "tax_total",
      "discount_total",
      "shipping_total",
      "metadata",
      "items.id",
      "items.title",
      "items.product_id",
      "items.variant_id",
      "items.variant_title",
      "items.quantity",
      "items.unit_price",
      "items.total",
      "items.thumbnail",
      "items.metadata",
      "items.requires_shipping",
      "shipping_address.first_name",
      "shipping_address.last_name",
      "shipping_address.address_1",
      "shipping_address.address_2",
      "shipping_address.city",
      "shipping_address.province",
      "shipping_address.postal_code",
      "shipping_address.country_code",
      "shipping_address.phone",
      "payment_status",
    ],
    filters: { id: orderId },
  });
  return data?.[0] ?? null;
}
