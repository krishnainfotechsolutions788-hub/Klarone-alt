import { randomUUID } from "node:crypto";
import type { MedusaContainer } from "@medusajs/framework/types";
import {
  COD_REASON_MESSAGES,
  INDIAN_STATES,
  checkoutTotals,
  inrToPaise,
  isValidEmail,
  isValidPincode,
  normalizeGstin,
  normalizePhone,
  stateCodeForName,
  type CheckoutAddress,
  type CheckoutConfig,
  type CheckoutPrepaidOrderResponse,
  type CheckoutResult,
  type CheckoutSessionStatusResponse,
  type CheckoutTotals,
  type CodStatus,
  type OrderSummary,
  type PaymentMethod,
} from "@klarone/shared";
import { CheckoutError } from "./api";
import { getCheckoutConfig } from "./checkout-config";
import {
  addCodFeeLine,
  ensureShippingMethod,
  normalizeCartBeforePayment,
  placeMedusaOrderFromCart,
  realItems,
  removeCodFeeLines,
  retrieveCartSnapshot,
  retrieveOrderGraph,
  revalidateCartForCheckout,
  totalsForCart,
  type CartSnapshot,
} from "./cart";
import { getPg, rowsOf } from "./pg";
import { checkServiceability } from "./serviceability";
import {
  createRazorpayOrder,
  refundRazorpayPayment,
} from "./razorpay";
import { sendAutoRefundEmail, sendOrderEmails, type EmailOrderItem } from "./notifications";
import { trackPurchase } from "./analytics";
import { recordAiPurchaseOutcome } from "./ai-store";
import { issueInvoiceForOrder } from "./invoice";

export interface CheckoutSessionRow {
  id: string;
  idempotency_key: string;
  cart_id: string;
  payment_method: PaymentMethod;
  status: string;
  email: string;
  phone: string;
  shipping_address: any;
  billing_address: any;
  buyer_gstin: string | null;
  legal_business_name: string | null;
  state_code: string | null;
  amount_paise: number;
  cod_fee_paise: number;
  razorpay_order_id: string | null;
  razorpay_payment_id: string | null;
  order_id: string | null;
  failure_reason: string | null;
  expires_at: string | Date | null;
  completed_at: string | Date | null;
  created_at: string | Date;
  updated_at: string | Date;
}

function newId(prefix: string): string {
  return `${prefix}_${randomUUID().replace(/-/g, "").slice(0, 24)}`;
}

// ---------------------------------------------------------------------------
// In-process per-key mutex (single backend instance). Cross-instance safety is
// backed by atomic status claims in Postgres and idempotent Medusa completion.
// ---------------------------------------------------------------------------
const locks = new Map<string, Promise<void>>();

async function withLock<T>(key: string, fn: () => Promise<T>): Promise<T> {
  const previous = locks.get(key) ?? Promise.resolve();
  let release: () => void = () => {};
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const queued = previous.then(() => gate);
  locks.set(key, queued);
  await previous.catch(() => undefined);
  try {
    return await fn();
  } finally {
    release();
    if (locks.get(key) === queued) locks.delete(key);
  }
}

// ---------------------------------------------------------------------------
// Address validation
// ---------------------------------------------------------------------------
export interface ValidatedCheckoutContact {
  address: CheckoutAddress;
  email: string;
  phone: string;
  buyer_gstin: string | null;
  legal_business_name: string | null;
  state_code: string;
  full_name: string;
}

function asString(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

export function validateCheckoutAddress(raw: unknown): ValidatedCheckoutContact {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    throw new CheckoutError("VALIDATION_ERROR", "Delivery address is required.", {
      field: "address",
    });
  }
  const input = raw as Record<string, unknown>;
  const fullName = asString(input.full_name);
  if (fullName.length < 2 || fullName.length > 120) {
    throw new CheckoutError("VALIDATION_ERROR", "Enter your full name.", {
      field: "full_name",
    });
  }
  const phone = normalizePhone(asString(input.phone));
  if (!phone) {
    throw new CheckoutError(
      "VALIDATION_ERROR",
      "Enter a valid 10-digit Indian mobile number.",
      { field: "phone" }
    );
  }
  const email = asString(input.email).toLowerCase();
  if (!isValidEmail(email)) {
    throw new CheckoutError("VALIDATION_ERROR", "Enter a valid email address.", {
      field: "email",
    });
  }
  const line1 = asString(input.address_line1);
  if (line1.length < 5 || line1.length > 200) {
    throw new CheckoutError("VALIDATION_ERROR", "Enter your street address.", {
      field: "address_line1",
    });
  }
  const line2 = asString(input.address_line2);
  if (line2.length > 200) {
    throw new CheckoutError("VALIDATION_ERROR", "Address line 2 is too long.", {
      field: "address_line2",
    });
  }
  const landmark = asString(input.landmark);
  if (landmark.length > 200) {
    throw new CheckoutError("VALIDATION_ERROR", "Landmark is too long.", {
      field: "landmark",
    });
  }
  const pincode = asString(input.pincode);
  if (!isValidPincode(pincode)) {
    throw new CheckoutError("VALIDATION_ERROR", "Enter a valid 6-digit pincode.", {
      field: "pincode",
    });
  }
  const city = asString(input.city);
  if (city.length < 2 || city.length > 100) {
    throw new CheckoutError("VALIDATION_ERROR", "Enter your city.", { field: "city" });
  }
  const stateRaw = asString(input.state);
  const state =
    INDIAN_STATES.find(
      (entry) =>
        entry.name.toLowerCase() === stateRaw.toLowerCase() || entry.code === stateRaw
    ) ?? null;
  if (!state) {
    throw new CheckoutError("VALIDATION_ERROR", "Select a valid Indian state.", {
      field: "state",
    });
  }
  const stateCode =
    stateCodeForName(state.name) ?? state.code ?? (stateCodeForName(asString(input.state_code)) ?? undefined);
  if (!stateCode) {
    throw new CheckoutError("VALIDATION_ERROR", "Select a valid Indian state.", {
      field: "state",
    });
  }

  let buyerGstin: string | null = null;
  const gstinRaw = asString(input.gstin).toUpperCase();
  if (gstinRaw) {
    const normalized = normalizeGstin(gstinRaw);
    if (!normalized) {
      throw new CheckoutError(
        "VALIDATION_ERROR",
        "Enter a valid 15-character GSTIN (including the checksum).",
        { field: "gstin" }
      );
    }
    buyerGstin = normalized;
    const gstStateCode = normalized.slice(0, 2);
    // GSTIN state prefix must match the delivery state for a valid tax invoice.
    if (gstStateCode !== state.code) {
      // Interstate GSTIN is allowed for B2B invoices; place of supply stays the
      // delivery state, so only structural/checksum validation is enforced here.
    }
  }
  const legalBusinessName = asString(input.legal_business_name);
  if (buyerGstin && legalBusinessName.length < 2) {
    throw new CheckoutError(
      "VALIDATION_ERROR",
      "Business legal name is required when GSTIN is provided.",
      { field: "legal_business_name" }
    );
  }
  if (legalBusinessName.length > 200) {
    throw new CheckoutError("VALIDATION_ERROR", "Business name is too long.", {
      field: "legal_business_name",
    });
  }

  return {
    address: {
      full_name: fullName,
      phone,
      email,
      address_line1: line1,
      address_line2: line2 || null,
      landmark: landmark || null,
      pincode,
      city,
      state: state.name,
      state_code: stateCode,
      gstin: buyerGstin,
      legal_business_name: legalBusinessName || null,
    },
    email,
    phone,
    buyer_gstin: buyerGstin,
    legal_business_name: legalBusinessName || null,
    state_code: stateCode,
    full_name: fullName,
  };
}

function addressFromStoredRow(session: CheckoutSessionRow): CheckoutAddress {
  const address = session.shipping_address as any;
  return {
    full_name:
      String(address?.full_name ?? "").trim() ||
      `${address?.first_name ?? ""} ${address?.last_name ?? ""}`.trim() ||
      "Customer",
    phone: String(address?.phone ?? session.phone),
    email: String(address?.email ?? session.email),
    address_line1: String(address?.address_line1 ?? address?.address_1 ?? ""),
    address_line2: address?.address_line2 ?? address?.address_2 ?? null,
    landmark: address?.landmark ?? null,
    pincode: String(address?.pincode ?? address?.postal_code ?? ""),
    city: String(address?.city ?? ""),
    state: String(address?.state ?? address?.province ?? ""),
    state_code: address?.state_code ?? session.state_code,
    gstin: session.buyer_gstin,
    legal_business_name: session.legal_business_name,
  };
}

// ---------------------------------------------------------------------------
// Session persistence
// ---------------------------------------------------------------------------
const SESSION_UPDATE_COLUMNS = new Set([
  "status",
  "email",
  "phone",
  "shipping_address",
  "billing_address",
  "buyer_gstin",
  "legal_business_name",
  "state_code",
  "amount_paise",
  "cod_fee_paise",
  "razorpay_order_id",
  "razorpay_payment_id",
  "order_id",
  "failure_reason",
  "expires_at",
  "completed_at",
]);

export async function getSessionById(
  container: MedusaContainer,
  id: string
): Promise<CheckoutSessionRow | null> {
  const pg = getPg(container);
  const rows = rowsOf<CheckoutSessionRow>(
    await pg.raw(`select * from "checkout_session" where id = ? limit 1`, [id])
  );
  return rows[0] ?? null;
}

export async function getSessionByIdempotencyKey(
  container: MedusaContainer,
  key: string
): Promise<CheckoutSessionRow | null> {
  const pg = getPg(container);
  const rows = rowsOf<CheckoutSessionRow>(
    await pg.raw(`select * from "checkout_session" where idempotency_key = ? limit 1`, [key])
  );
  return rows[0] ?? null;
}

export async function getSessionByRazorpayOrderId(
  container: MedusaContainer,
  razorpayOrderId: string
): Promise<CheckoutSessionRow | null> {
  const pg = getPg(container);
  const rows = rowsOf<CheckoutSessionRow>(
    await pg.raw(`select * from "checkout_session" where razorpay_order_id = ? limit 1`, [
      razorpayOrderId,
    ])
  );
  return rows[0] ?? null;
}

export async function getSessionByOrderId(
  container: MedusaContainer,
  orderId: string
): Promise<CheckoutSessionRow | null> {
  const pg = getPg(container);
  const rows = rowsOf<CheckoutSessionRow>(
    await pg.raw(`select * from "checkout_session" where order_id = ? order by created_at desc limit 1`, [
      orderId,
    ])
  );
  return rows[0] ?? null;
}

export async function updateSession(
  container: MedusaContainer,
  id: string,
  patch: Record<string, unknown>
): Promise<void> {
  const entries = Object.entries(patch).filter(([column]) =>
    SESSION_UPDATE_COLUMNS.has(column)
  );
  if (entries.length === 0) return;
  const pg = getPg(container);
  const assignments: string[] = [];
  const values: unknown[] = [];
  for (const [column, value] of entries) {
    assignments.push(`"${column}" = ?`);
    if (column === "shipping_address" || column === "billing_address") {
      values.push(value === null || value === undefined ? null : JSON.stringify(value));
    } else {
      values.push(value ?? null);
    }
  }
  values.push(id);
  await pg.raw(
    `update "checkout_session" set ${assignments.join(", ")}, updated_at = now() where id = ?`,
    values
  );
}

export interface InsertSessionInput {
  idempotencyKey: string;
  cartId: string;
  paymentMethod: PaymentMethod;
  status: string;
  email: string;
  phone: string;
  address: CheckoutAddress;
  buyerGstin: string | null;
  legalBusinessName: string | null;
  stateCode: string;
  amountPaise: number;
  codFeePaise: number;
  expiresAt: Date | null;
}

export async function insertSession(
  container: MedusaContainer,
  input: InsertSessionInput
): Promise<{ session: CheckoutSessionRow; created: boolean }> {
  const pg = getPg(container);
  const id = newId("chks");
  try {
    await pg.raw(
      `insert into "checkout_session"
        (id, idempotency_key, cart_id, payment_method, status, email, phone,
         shipping_address, billing_address, buyer_gstin, legal_business_name,
         state_code, amount_paise, cod_fee_paise, expires_at)
       values (?, ?, ?, ?, ?, ?, ?, ?::jsonb, ?::jsonb, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        input.idempotencyKey,
        input.cartId,
        input.paymentMethod,
        input.status,
        input.email,
        input.phone,
        JSON.stringify(input.address),
        JSON.stringify(input.address),
        input.buyerGstin,
        input.legalBusinessName,
        input.stateCode,
        input.amountPaise,
        input.codFeePaise,
        input.expiresAt,
      ]
    );
    const session = await getSessionById(container, id);
    if (!session) throw new Error("Failed to load newly created checkout session");
    return { session, created: true };
  } catch (error) {
    const anyError = error as { code?: string; message?: string };
    if (anyError?.code === "23505" || /duplicate key|unique/i.test(anyError?.message ?? "")) {
      const existing = await getSessionByIdempotencyKey(container, input.idempotencyKey);
      if (existing) return { session: existing, created: false };
    }
    throw error;
  }
}

// ---------------------------------------------------------------------------
// Totals/result helpers
// ---------------------------------------------------------------------------
export function totalsFromSession(session: CheckoutSessionRow): CheckoutTotals {
  const amount = Number(session.amount_paise) || 0;
  const codFee = Number(session.cod_fee_paise) || 0;
  const method: PaymentMethod = session.payment_method === "cod" ? "cod" : "prepaid";
  return checkoutTotals({
    item_total_paise: Math.max(0, amount - codFee),
    discount_paise: 0,
    shipping_paise: 0,
    cod_fee_paise: codFee,
    payment_method: method,
  });
}

async function orderResultFromSession(
  container: MedusaContainer,
  session: CheckoutSessionRow,
  alreadyCompleted: boolean
): Promise<CheckoutResult> {
  const order = session.order_id
    ? await retrieveOrderGraph(container, session.order_id).catch(() => null)
    : null;
  const ops = await getOrderOperations(container, session.order_id ?? "").catch(() => null);
  const method: PaymentMethod = session.payment_method === "cod" ? "cod" : "prepaid";
  return {
    checkout_session_id: session.id,
    status: session.status,
    payment_method: method,
    order_id: String(session.order_id ?? ""),
    display_id: order?.display_id ?? null,
    email: session.email,
    totals: totalsFromSession(session),
    ...(method === "cod"
      ? {
          cod_status: (ops?.cod_status as CodStatus | undefined) ?? "pending_confirmation",
          confirmation_due_at: ops?.confirmation_due_at
            ? new Date(ops.confirmation_due_at).toISOString()
            : null,
        }
      : {}),
    already_completed: alreadyCompleted,
  };
}

export function sessionCreationConflict(
  session: CheckoutSessionRow,
  cartId: string,
  paymentMethod: PaymentMethod
): void {
  if (session.cart_id !== cartId || session.payment_method !== paymentMethod) {
    throw new CheckoutError(
      "CONFLICT",
      "This checkout attempt was already used with different cart details.",
      { checkout_session_id: session.id }
    );
  }
}

// ---------------------------------------------------------------------------
// Order ops/tax records
// ---------------------------------------------------------------------------
export async function recordOrderTaxDetails(
  container: MedusaContainer,
  input: {
    orderId: string;
    session: CheckoutSessionRow;
  }
): Promise<void> {
  const pg = getPg(container);
  const { session } = input;
  await pg.raw(
    `insert into "order_tax_details"
      (order_id, buyer_gstin, legal_business_name, place_of_supply_state_code, is_business_order, invoice_email)
     values (?, ?, ?, ?, ?, ?)
     on conflict (order_id) do update set
       buyer_gstin = excluded.buyer_gstin,
       legal_business_name = excluded.legal_business_name,
       place_of_supply_state_code = excluded.place_of_supply_state_code,
       is_business_order = excluded.is_business_order,
       invoice_email = excluded.invoice_email`,
    [
      input.orderId,
      session.buyer_gstin,
      session.legal_business_name,
      session.state_code ?? "27",
      Boolean(session.buyer_gstin),
      session.email,
    ]
  );
}

export async function recordOrderOperations(
  container: MedusaContainer,
  input: {
    orderId: string;
    paymentMethod: PaymentMethod;
    codStatus: CodStatus;
    codFeePaise: number;
    codAmountDuePaise: number;
    confirmationDueAt: Date | null;
    notes?: string | null;
  }
): Promise<void> {
  const pg = getPg(container);
  await pg.raw(
    `insert into "order_operations"
      (order_id, payment_method, cod_status, cod_fee_paise, cod_amount_due_paise, confirmation_due_at, notes)
     values (?, ?, ?, ?, ?, ?, ?)
     on conflict (order_id) do update set
       payment_method = excluded.payment_method,
       cod_status = excluded.cod_status,
       cod_fee_paise = excluded.cod_fee_paise,
       cod_amount_due_paise = excluded.cod_amount_due_paise,
       confirmation_due_at = excluded.confirmation_due_at,
       notes = coalesce(excluded.notes, "order_operations".notes),
       updated_at = now()`,
    [
      input.orderId,
      input.paymentMethod,
      input.codStatus,
      input.codFeePaise,
      input.codAmountDuePaise,
      input.confirmationDueAt,
      input.notes ?? null,
    ]
  );
}

export interface OrderOperationsRow {
  order_id: string;
  payment_method: PaymentMethod;
  cod_status: CodStatus;
  cod_fee_paise: number;
  cod_amount_due_paise: number;
  confirmation_due_at: string | Date | null;
  confirmed_by: string | null;
  confirmed_at: string | Date | null;
  rto_reason: string | null;
  rto_initiated_at: string | Date | null;
  notes: string | null;
}

export async function getOrderOperations(
  container: MedusaContainer,
  orderId: string
): Promise<OrderOperationsRow | null> {
  if (!orderId) return null;
  const pg = getPg(container);
  const rows = rowsOf<OrderOperationsRow>(
    await pg.raw(`select * from "order_operations" where order_id = ? limit 1`, [orderId])
  );
  return rows[0] ?? null;
}

export interface OrderTaxDetailsRow {
  order_id: string;
  buyer_gstin: string | null;
  legal_business_name: string | null;
  place_of_supply_state_code: string;
  is_business_order: boolean;
  invoice_email: string | null;
}

export async function getOrderTaxDetails(
  container: MedusaContainer,
  orderId: string
): Promise<OrderTaxDetailsRow | null> {
  if (!orderId) return null;
  const pg = getPg(container);
  const rows = rowsOf<OrderTaxDetailsRow>(
    await pg.raw(`select * from "order_tax_details" where order_id = ? limit 1`, [orderId])
  );
  return rows[0] ?? null;
}

export async function findInvoiceForOrder(
  container: MedusaContainer,
  orderId: string
): Promise<{ invoice_number: string; pdf_object_key: string; status: string } | null> {
  if (!orderId) return null;
  const pg = getPg(container);
  const rows = rowsOf<{ invoice_number: string; pdf_object_key: string; status: string }>(
    await pg.raw(
      `select invoice_number, pdf_object_key, status from "invoice" where order_id = ? limit 1`,
      [orderId]
    )
  );
  return rows[0] ?? null;
}

// ---------------------------------------------------------------------------
// Email helpers
// ---------------------------------------------------------------------------
function shippingAddressLine(address: CheckoutAddress): string {
  const parts = [
    address.address_line1,
    address.address_line2,
    address.landmark,
    `${address.city}, ${address.state} ${address.pincode}`,
  ].filter((part) => Boolean(part && String(part).trim()));
  return parts.join("\n");
}

function customerNameFromOrder(order: any, session: CheckoutSessionRow): string {
  const address = order?.shipping_address;
  const name = [address?.first_name, address?.last_name]
    .filter(Boolean)
    .join(" ")
    .trim();
  if (name && name !== ".") return name;
  const stored = addressFromStoredRow(session);
  return stored.full_name;
}

function emailItemsFromOrder(order: any): EmailOrderItem[] {
  const items = Array.isArray(order?.items) ? order.items : [];
  return items
    .filter((item: any) => item?.metadata?.klarone_line !== "cod_fee")
    .map((item: any) => ({
      title: String(item.title ?? item.product_title ?? "Item"),
      variant_title: item.variant_title ?? null,
      quantity: Number(item.quantity) || 1,
      total_paise: inrToPaise(item.total),
    }));
}

async function notifyOrderPlaced(
  container: MedusaContainer,
  input: {
    orderId: string;
    session: CheckoutSessionRow;
    paymentMethod: PaymentMethod;
    grandTotalPaise: number;
    codFeePaise: number;
    codAmountDuePaise: number;
    paymentId?: string | null;
  }
): Promise<void> {
  try {
    const order = await retrieveOrderGraph(container, input.orderId);
    if (!order?.email) return;
    await sendOrderEmails(container, {
      orderId: input.orderId,
      displayId: order.display_id ?? null,
      email: String(order.email || input.session.email),
      customerName: customerNameFromOrder(order, input.session),
      items: emailItemsFromOrder(order),
      paymentMethod: input.paymentMethod,
      grandTotalPaise: input.grandTotalPaise,
      codFeePaise: input.codFeePaise,
      codAmountDuePaise: input.codAmountDuePaise,
      paymentId: input.paymentId ?? null,
      shippingAddressLine: shippingAddressLine(addressFromStoredRow(input.session)),
    });
    await trackPurchase({
      orderId: input.orderId,
      amountPaise: input.grandTotalPaise,
      paymentMethod: input.paymentMethod,
      email: String(order.email || input.session.email),
    });
    await recordAiPurchaseOutcome(container, {
      orderId: input.orderId,
      order,
      cartId: input.session.cart_id,
    });
    // GST invoice timing (PAYMENT_SPEC.md §9.2, OD-P05 provisional):
    // prepaid orders are invoiced on placement after capture; COD orders are
    // invoiced when the order is confirmed (confirmCodOrder in ./invoice).
    if (input.paymentMethod === "prepaid") {
      await issueInvoiceForOrder(container, input.orderId, {
        trigger: "order_placed",
      }).catch((error) => {
        console.error(`[invoice] issuance failed order=${input.orderId}`, error);
      });
    } else {
      console.log(`[invoice] deferred until COD confirmation order=${input.orderId}`);
    }
  } catch (error) {
    console.error("[checkout] post-order notification failed", error);
  }
}

// ---------------------------------------------------------------------------
// Prepaid: create Razorpay order / session
// ---------------------------------------------------------------------------
export async function createPrepaidCheckout(
  container: MedusaContainer,
  input: {
    cartId: string;
    addressRaw: unknown;
    idempotencyKey?: string | null;
  }
): Promise<CheckoutPrepaidOrderResponse> {
  const validated = validateCheckoutAddress(input.addressRaw);
  const config = getCheckoutConfig();
  const key = input.idempotencyKey?.trim() || newId("idem");

  return withLock(`cart:${input.cartId}`, async () => {
    const existing = await getSessionByIdempotencyKey(container, key);
    if (existing) {
      sessionCreationConflict(existing, input.cartId, "prepaid");
      if (existing.status === "confirmed" && existing.order_id) {
        throw new CheckoutError(
          "CONFLICT",
          "This checkout has already been completed.",
          { checkout_session_id: existing.id, order_id: existing.order_id, reason: "already_completed" }
        );
      }
      const expiresAt = existing.expires_at ? new Date(existing.expires_at).getTime() : 0;
      if (
        existing.status === "pending_payment" &&
        existing.razorpay_order_id &&
        expiresAt > Date.now() &&
        existing.amount_paise > 0
      ) {
        return prepaidCreateResponseFromSession(existing, validated);
      }
      throw new CheckoutError(
        "CONFLICT",
        "This checkout attempt is no longer active. Please start a new payment attempt.",
        { checkout_session_id: existing.id, reason: `attempt_${existing.status}` }
      );
    }

    let cart = await retrieveCartSnapshot(container, input.cartId);
    if (cart.completed_at) {
      throw new CheckoutError("CONFLICT", "This cart has already been used for an order.");
    }
    if (realItems(cart).length === 0) {
      throw new CheckoutError("UNPROCESSABLE", "Your cart is empty.");
    }
    if (cart.cod_fee_paise > 0) {
      await removeCodFeeLines(container, cart);
    }
    // Normalize address/contact + ensure shipping method before snapshotting
    // the authoritative amount.
    await normalizeCartBeforePayment(container, input.cartId, {
      address: validated.address,
      email: validated.email,
      phone: validated.phone,
    });
    const serviceability = await checkServiceability(container, {
      pincode: validated.address.pincode,
      cartId: input.cartId,
    });
    if (!serviceability.serviceable) {
      throw new CheckoutError(
        "UNSERVICEABLE_PINCODE",
        "Delivery is not available for this pincode.",
        { reason: "pincode_unserviceable", pincode: validated.address.pincode }
      );
    }
    cart = await retrieveCartSnapshot(container, input.cartId);
    await revalidateCartForCheckout(container, cart);
    const totals = totalsForCart(cart, "prepaid");
    const amountPaise = totals.grand_total_paise;
    if (!Number.isInteger(amountPaise) || amountPaise <= 0) {
      throw new CheckoutError("UNPROCESSABLE", "Your cart total is not valid for payment.");
    }
    const expiresAt = new Date(Date.now() + config.checkoutSessionTtlMinutes * 60 * 1000);

    const { session, created } = await insertSession(container, {
      idempotencyKey: key,
      cartId: input.cartId,
      paymentMethod: "prepaid",
      status: "pending_payment",
      email: validated.email,
      phone: validated.phone,
      address: validated.address,
      buyerGstin: validated.buyer_gstin,
      legalBusinessName: validated.legal_business_name,
      stateCode: validated.state_code,
      amountPaise,
      codFeePaise: 0,
      expiresAt,
    });
    if (!created) {
      sessionCreationConflict(session, input.cartId, "prepaid");
      if (session.status === "confirmed" && session.order_id) {
        throw new CheckoutError("CONFLICT", "This checkout has already been completed.", {
          checkout_session_id: session.id,
          order_id: session.order_id,
          reason: "already_completed",
        });
      }
      if (
        session.status === "pending_payment" &&
        session.razorpay_order_id &&
        session.expires_at &&
        new Date(session.expires_at).getTime() > Date.now()
      ) {
        return prepaidCreateResponseFromSession(session, validated);
      }
      throw new CheckoutError("CONFLICT", "This checkout attempt is no longer active.", {
        checkout_session_id: session.id,
        reason: `attempt_${session.status}`,
      });
    }

    let razorpayOrder;
    try {
      razorpayOrder = await createRazorpayOrder({
        amountPaise: session.amount_paise,
        receipt: session.id,
        notes: {
          checkout_session_id: session.id,
          cart_id: input.cartId,
          payment_method: "prepaid",
          ...(validated.email ? { customer_email: validated.email } : {}),
        },
      });
    } catch (error) {
      await updateSession(container, session.id, {
        status: "failed",
        failure_reason: "razorpay_order_create_failed",
      }).catch(() => undefined);
      throw error;
    }
    await updateSession(container, session.id, {
      razorpay_order_id: razorpayOrder.id,
    });
    const updated = (await getSessionById(container, session.id)) ?? session;
    const response = prepaidCreateResponseFromSession(updated, validated);
    response.razorpay_order_id = razorpayOrder.id;
    response.mock = razorpayOrder.mock;
    response.amount_paise = razorpayOrder.amount;
    return response;
  });
}

function prepaidCreateResponseFromSession(
  session: CheckoutSessionRow,
  validated: ValidatedCheckoutContact
): CheckoutPrepaidOrderResponse {
  const config = getCheckoutConfig();
  return {
    checkout_session_id: session.id,
    status: session.status,
    payment_method: "prepaid",
    razorpay_order_id: session.razorpay_order_id ?? "",
    razorpay_key_id: session.razorpay_order_id?.startsWith("order_mock_")
      ? null
      : config.razorpayKeyId,
    amount_paise: Number(session.amount_paise) || 0,
    currency: "INR",
    mock: session.razorpay_order_id?.startsWith("order_mock_") ?? config.razorpayMock,
    totals: totalsFromSession(session),
    customer: {
      name: validated.full_name,
      email: session.email,
      phone: session.phone,
    },
  };
}

// ---------------------------------------------------------------------------
// Prepaid: idempotent completion (browser verify + webhook)
// ---------------------------------------------------------------------------
async function findOrderIdByCart(
  container: MedusaContainer,
  cartId: string
): Promise<string | null> {
  try {
    const query: any = container.resolve("query");
    const { data } = await query.graph({
      entity: "order_cart",
      fields: ["order_id", "cart_id"],
      filters: { cart_id: cartId },
    });
    const orderId = data?.[0]?.order_id;
    return orderId ? String(orderId) : null;
  } catch (error) {
    console.warn("[checkout] order_cart lookup failed", (error as Error)?.message);
    return null;
  }
}

export async function completePrepaidPayment(
  container: MedusaContainer,
  input: {
    sessionId?: string;
    razorpayOrderId?: string;
    razorpayPaymentId: string;
    source: "browser" | "webhook";
    amountPaiseFromEvent?: number;
  }
): Promise<CheckoutResult> {
  const found = input.sessionId
    ? await getSessionById(container, input.sessionId)
    : input.razorpayOrderId
      ? await getSessionByRazorpayOrderId(container, input.razorpayOrderId)
      : null;
  if (!found) {
    throw new CheckoutError("NOT_FOUND", "We couldn't find this payment attempt.", {
      reason: "session_not_found",
    });
  }
  if (found.payment_method !== "prepaid") {
    throw new CheckoutError("CONFLICT", "This checkout is not an online payment.");
  }
  if (
    input.razorpayOrderId &&
    found.razorpay_order_id &&
    found.razorpay_order_id !== input.razorpayOrderId
  ) {
    throw new CheckoutError(
      "CONFLICT",
      "The payment does not match this checkout attempt.",
      { reason: "razorpay_order_mismatch" }
    );
  }

  return withLock(`session:${found.id}`, async () => {
    const session = await getSessionById(container, found.id);
    if (!session) {
      throw new CheckoutError("NOT_FOUND", "We couldn't find this payment attempt.");
    }
    if (session.status === "confirmed" && session.order_id) {
      return orderResultFromSession(container, session, true);
    }
    if (session.status === "refunded" || session.status === "refund_pending") {
      throw new CheckoutError(
        "CART_CHANGED",
        "Your payment was refunded because the order could not be completed. We've emailed you the details.",
        {
          reason: session.failure_reason ?? "refunded",
          checkout_session_id: session.id,
          refund_status: session.status,
          payment_id: session.razorpay_payment_id,
        }
      );
    }
    if (session.status === "processing") {
      throw new CheckoutError(
        "PAYMENT_PENDING",
        "We're still confirming your payment. Please wait a moment.",
        { checkout_session_id: session.id }
      );
    }
    if (session.status === "expired" || session.status === "cancelled") {
      return refundCapturedPayment(container, {
        session,
        paymentId: input.razorpayPaymentId,
        amountPaise: session.amount_paise,
        reason: "payment_after_cancel",
        failureMessage:
          "This checkout had expired, so your payment has been refunded in full. We've emailed you the details.",
      });
    }
    if (
      session.status !== "pending_payment" &&
      session.status !== "payment_failed" &&
      session.status !== "failed"
    ) {
      throw new CheckoutError(
        "PAYMENT_PENDING",
        "This payment attempt can no longer be completed.",
        { checkout_session_id: session.id, status: session.status }
      );
    }

    const pg = getPg(container);
    const claimed = rowsOf<{ id: string }>(
      await pg.raw(
        `update "checkout_session"
            set status = 'processing',
                razorpay_payment_id = coalesce(?, razorpay_payment_id),
                updated_at = now()
          where id = ? and status in ('pending_payment','payment_failed','failed')
          returning id`,
        [input.razorpayPaymentId, session.id]
      )
    );
    if (claimed.length === 0) {
      const latest = await getSessionById(container, session.id);
      if (latest?.status === "confirmed" && latest.order_id) {
        return orderResultFromSession(container, latest, true);
      }
      throw new CheckoutError(
        "PAYMENT_PENDING",
        "We're still confirming your payment. Please wait a moment.",
        { checkout_session_id: session.id }
      );
    }

    if (
      input.amountPaiseFromEvent !== undefined &&
      input.amountPaiseFromEvent !== Number(session.amount_paise)
    ) {
      await updateSession(container, session.id, {
        status: "processing",
        razorpay_payment_id: input.razorpayPaymentId,
      });
      return refundCapturedPayment(container, {
        session: { ...session, razorpay_payment_id: input.razorpayPaymentId },
        paymentId: input.razorpayPaymentId,
        amountPaise: input.amountPaiseFromEvent,
        reason: "amount_mismatch",
        failureMessage:
          "The payment amount did not match your order total, so the payment has been refunded in full.",
      });
    }

    const address = addressFromStoredRow(session);
    let cart: CartSnapshot | null = null;
    let failure: { reason: string; message: string } | null = null;
    try {
      await normalizeCartBeforePayment(container, session.cart_id, {
        address,
        email: session.email,
        phone: session.phone,
      });
      cart = await retrieveCartSnapshot(container, session.cart_id);
      if (cart.completed_at) {
        const existingOrderId = await findOrderIdByCart(container, session.cart_id);
        if (existingOrderId) {
          // Order was placed by a concurrent/earlier attempt; finalize this session.
          await finalizePrepaidOrder(container, {
            session: { ...session, razorpay_payment_id: input.razorpayPaymentId },
            orderId: existingOrderId,
          });
          const latest = (await getSessionById(container, session.id)) ?? session;
          return orderResultFromSession(container, latest, true);
        }
        failure = {
          reason: "cart_already_completed",
          message: "This cart was already used for another order.",
        };
      } else {
        await revalidateCartForCheckout(container, cart);
        const liveTotals = totalsForCart(cart, "prepaid");
        if (liveTotals.grand_total_paise !== Number(session.amount_paise)) {
          failure = {
            reason: "price_changed",
            message: "Your cart total changed before the payment was completed.",
          };
        }
      }
    } catch (error) {
      if (error instanceof CheckoutError && error.code === "NOT_FOUND") {
        failure = { reason: "cart_not_found", message: "Your cart is no longer available." };
      } else if (
        error instanceof CheckoutError &&
        (error.code === "UNPROCESSABLE" || error.code === "OUT_OF_STOCK")
      ) {
        failure = {
          reason: String(error.details?.reason ?? "out_of_stock"),
          message: error.message,
        };
      } else {
        console.error("[checkout] cart revalidation error", error);
        failure = {
          reason: "cart_validation_failed",
          message: "We couldn't validate your cart.",
        };
      }
    }

    if (failure) {
      return refundCapturedPayment(container, {
        session: { ...session, razorpay_payment_id: input.razorpayPaymentId },
        paymentId: input.razorpayPaymentId,
        amountPaise: Number(session.amount_paise),
        reason: failure.reason,
        failureMessage: `${failure.message} Your payment has been refunded in full. We've emailed you the details.`,
        failureLogMessage: failure.message,
      });
    }

    let orderId: string;
    try {
      orderId = await placeMedusaOrderFromCart(container, session.cart_id);
    } catch (error) {
      console.error("[checkout] order completion failed after payment", error);
      const existingOrderId = await findOrderIdByCart(container, session.cart_id);
      if (existingOrderId) {
        orderId = existingOrderId;
      } else {
        return refundCapturedPayment(container, {
          session: { ...session, razorpay_payment_id: input.razorpayPaymentId },
          paymentId: input.razorpayPaymentId,
          amountPaise: Number(session.amount_paise),
          reason: "order_completion_failed",
          failureMessage:
            "We couldn't place your order, so your payment has been refunded in full. We've emailed you the details.",
          failureLogMessage: error instanceof Error ? error.message : "order completion failed",
        });
      }
    }

    await finalizePrepaidOrder(container, {
      session: { ...session, razorpay_payment_id: input.razorpayPaymentId },
      orderId,
    });
    const latest = (await getSessionById(container, session.id)) ?? session;
    return orderResultFromSession(container, latest, false);
  });
}

async function finalizePrepaidOrder(
  container: MedusaContainer,
  input: { session: CheckoutSessionRow; orderId: string }
): Promise<void> {
  const { session, orderId } = input;
  const order = await retrieveOrderGraph(container, orderId).catch(() => null);
  const grandTotalPaise = order?.total !== undefined
    ? inrToPaise(order.total)
    : Number(session.amount_paise);
  await recordOrderTaxDetails(container, { orderId, session });
  await recordOrderOperations(container, {
    orderId,
    paymentMethod: "prepaid",
    codStatus: "not_applicable",
    codFeePaise: 0,
    codAmountDuePaise: 0,
    confirmationDueAt: null,
  });
  await updateSession(container, session.id, {
    status: "confirmed",
    order_id: orderId,
    razorpay_payment_id: session.razorpay_payment_id,
    failure_reason: null,
    completed_at: new Date(),
  });
  await notifyOrderPlaced(container, {
    orderId,
    session: { ...session, order_id: orderId, status: "confirmed" },
    paymentMethod: "prepaid",
    grandTotalPaise,
    codFeePaise: 0,
    codAmountDuePaise: 0,
    paymentId: session.razorpay_payment_id,
  });
}

async function refundCapturedPayment(
  container: MedusaContainer,
  input: {
    session: CheckoutSessionRow;
    paymentId: string;
    amountPaise: number;
    reason: string;
    failureMessage: string;
    failureLogMessage?: string;
  }
): Promise<never> {
  const { session } = input;
  let refundId: string | null = null;
  let refundStatus = "failed";
  try {
    const refund = await refundRazorpayPayment({
      paymentId: input.paymentId,
      amountPaise: input.amountPaise,
      reason: input.reason,
      notes: {
        checkout_session_id: session.id,
        cart_id: session.cart_id,
        reason: input.reason,
      },
    });
    refundId = refund.id;
    refundStatus = refund.status;
    await updateSession(container, session.id, {
      status: "refunded",
      razorpay_payment_id: input.paymentId,
      failure_reason: input.reason,
      completed_at: new Date(),
    });
  } catch (error) {
    console.error(
      `[checkout] AUTO-REFUND FAILED session=${session.id} payment=${input.paymentId} reason=${input.reason}`,
      error
    );
    await updateSession(container, session.id, {
      status: "refund_pending",
      razorpay_payment_id: input.paymentId,
      failure_reason: input.reason,
    }).catch(() => undefined);
  }
  await sendAutoRefundEmail(container, {
    referenceId: session.id,
    email: session.email,
    customerName: addressFromStoredRow(session).full_name,
    amountPaise: input.amountPaise,
    reason:
      input.failureLogMessage ??
      (input.reason === "amount_mismatch"
        ? "the payment amount did not match your order total"
        : "your order could not be completed"),
    paymentId: input.paymentId,
  });
  throw new CheckoutError("CART_CHANGED", input.failureMessage, {
    reason: input.reason,
    checkout_session_id: session.id,
    payment_id: input.paymentId,
    refund_id: refundId,
    refund_status: refundStatus,
    amount_paise: input.amountPaise,
  });
}

// ---------------------------------------------------------------------------
// COD: place order
// ---------------------------------------------------------------------------
export async function createCodCheckout(
  container: MedusaContainer,
  input: {
    cartId: string;
    addressRaw: unknown;
    idempotencyKey?: string | null;
  }
): Promise<CheckoutResult> {
  const validated = validateCheckoutAddress(input.addressRaw);
  const config = getCheckoutConfig();
  const key = input.idempotencyKey?.trim() || newId("idem");

  return withLock(`cart:${input.cartId}`, async () => {
    let existing = await getSessionByIdempotencyKey(container, key);
    if (existing) {
      sessionCreationConflict(existing, input.cartId, "cod");
      if (existing.status === "confirmed" && existing.order_id) {
        return orderResultFromSession(container, existing, true);
      }
      if (existing.status === "processing") {
        throw new CheckoutError(
          "PAYMENT_PENDING",
          "Your order is still being placed. Please wait a moment.",
          { checkout_session_id: existing.id }
        );
      }
      if (existing.status === "failed") {
        // Retry the same idempotency key with the cart snapshot fresh.
        await updateSession(container, existing.id, {
          status: "processing",
          failure_reason: null,
        });
        existing = (await getSessionById(container, existing.id)) ?? existing;
      } else {
        throw new CheckoutError(
          "CONFLICT",
          "This checkout attempt is no longer active. Please start a new order again.",
          { checkout_session_id: existing.id, reason: `attempt_${existing.status}` }
        );
      }
    }

    let cart = await retrieveCartSnapshot(container, input.cartId);
    if (cart.completed_at) {
      throw new CheckoutError("CONFLICT", "This cart has already been used for an order.");
    }
    if (realItems(cart).length === 0) {
      throw new CheckoutError("UNPROCESSABLE", "Your cart is empty.");
    }
    if (cart.cod_fee_paise > 0) {
      await removeCodFeeLines(container, cart);
    }
    await normalizeCartBeforePayment(container, input.cartId, {
      address: validated.address,
      email: validated.email,
      phone: validated.phone,
    });
    cart = await retrieveCartSnapshot(container, input.cartId);
    await revalidateCartForCheckout(container, cart);

    const serviceability = await checkServiceability(container, {
      pincode: validated.address.pincode,
      cartId: input.cartId,
    });
    if (!serviceability.serviceable) {
      if (existing) {
        await updateSession(container, existing.id, {
          status: "failed",
          failure_reason: "pincode_unserviceable",
        });
      }
      throw new CheckoutError("UNSERVICEABLE_PINCODE", "Delivery is not available for this pincode.", {
        reason: "pincode_unserviceable",
        pincode: validated.address.pincode,
      });
    }
    if (!serviceability.cod.available) {
      const reason = serviceability.cod.reason ?? "pincode_unserviceable";
      if (existing) {
        await updateSession(container, existing.id, {
          status: "failed",
          failure_reason: reason,
        });
      }
      throw new CheckoutError(
        "COD_NOT_ELIGIBLE",
        COD_REASON_MESSAGES[reason],
        { reason }
      );
    }

    const feePaise = serviceability.cod.fee_paise;
    const orderValuePaise = cart.grand_total_paise;
    const expectedGrandPaise = orderValuePaise + feePaise;
    const confirmationDueAt = new Date(
      Date.now() + config.codConfirmationSlaHours * 60 * 60 * 1000
    );

    let session: CheckoutSessionRow;
    if (existing) {
      await updateSession(container, existing.id, {
        status: "processing",
        email: validated.email,
        phone: validated.phone,
        shipping_address: validated.address,
        billing_address: validated.address,
        buyer_gstin: validated.buyer_gstin,
        legal_business_name: validated.legal_business_name,
        state_code: validated.state_code,
        amount_paise: expectedGrandPaise,
        cod_fee_paise: feePaise,
        expires_at: null,
        failure_reason: null,
      });
      session = (await getSessionById(container, existing.id)) ?? existing;
    } else {
      const inserted = await insertSession(container, {
        idempotencyKey: key,
        cartId: input.cartId,
        paymentMethod: "cod",
        status: "processing",
        email: validated.email,
        phone: validated.phone,
        address: validated.address,
        buyerGstin: validated.buyer_gstin,
        legalBusinessName: validated.legal_business_name,
        stateCode: validated.state_code,
        amountPaise: expectedGrandPaise,
        codFeePaise: feePaise,
        expiresAt: null,
      });
      session = inserted.session;
      if (!inserted.created) {
        sessionCreationConflict(session, input.cartId, "cod");
        if (session.status === "confirmed" && session.order_id) {
          return orderResultFromSession(container, session, true);
        }
        throw new CheckoutError("CONFLICT", "This checkout attempt is no longer active.", {
          checkout_session_id: session.id,
          reason: `attempt_${session.status}`,
        });
      }
    }

    if (feePaise > 0) {
      await addCodFeeLine(container, input.cartId, feePaise);
    }
    const snapshot = await retrieveCartSnapshot(container, input.cartId);
    const actualGrandPaise = snapshot.grand_total_paise;
    const actualFeePaise = snapshot.cod_fee_paise;
    if (
      actualGrandPaise !== Number(session.amount_paise) ||
      actualFeePaise !== Number(session.cod_fee_paise)
    ) {
      await updateSession(container, session.id, {
        amount_paise: actualGrandPaise,
        cod_fee_paise: actualFeePaise,
      });
      session = (await getSessionById(container, session.id)) ?? session;
    }
    const totals = totalsForCart(snapshot, "cod");

    let orderId: string;
    try {
      orderId = await placeMedusaOrderFromCart(container, input.cartId);
    } catch (error) {
      console.error("[checkout] COD order placement failed", error);
      const existingOrderId = await findOrderIdByCart(container, input.cartId);
      if (existingOrderId) {
        orderId = existingOrderId;
      } else {
        await updateSession(container, session.id, {
          status: "failed",
          failure_reason: "order_placement_failed",
        });
        // Remove the COD fee line so the customer can retry cleanly.
        const latestCart = await retrieveCartSnapshot(container, input.cartId).catch(() => null);
        if (latestCart?.cod_fee_paise) {
          await removeCodFeeLines(container, latestCart).catch(() => undefined);
        }
        throw error instanceof CheckoutError
          ? error
          : new CheckoutError("INTERNAL_ERROR", "We couldn't place your order. Please try again.");
      }
    }

    const order = await retrieveOrderGraph(container, orderId).catch(() => null);
    const grandTotalPaise = order?.total !== undefined ? inrToPaise(order.total) : actualGrandPaise;
    const codFeePaise = Number(session.cod_fee_paise) || actualFeePaise;
    const dueAt = confirmationDueAt.toISOString();
    await recordOrderTaxDetails(container, { orderId, session });
    await recordOrderOperations(container, {
      orderId,
      paymentMethod: "cod",
      codStatus: "pending_confirmation",
      codFeePaise,
      codAmountDuePaise: grandTotalPaise,
      confirmationDueAt,
      notes: "COD order placed — awaiting confirmation within SLA.",
    });
    await updateSession(container, session.id, {
      status: "confirmed",
      order_id: orderId,
      amount_paise: grandTotalPaise,
      cod_fee_paise: codFeePaise,
      completed_at: new Date(),
      failure_reason: null,
    });
    await notifyOrderPlaced(container, {
      orderId,
      session: { ...session, order_id: orderId, status: "confirmed" },
      paymentMethod: "cod",
      grandTotalPaise,
      codFeePaise,
      codAmountDuePaise: grandTotalPaise,
    });

    const latest = (await getSessionById(container, session.id)) ?? session;
    return {
      checkout_session_id: latest.id,
      status: "confirmed",
      payment_method: "cod",
      order_id: orderId,
      display_id: order?.display_id ?? null,
      email: validated.email,
      totals: {
        ...totals,
        grand_total_paise: grandTotalPaise,
        cod_fee_paise: codFeePaise,
        payable_on_delivery_paise: grandTotalPaise,
        payable_now_paise: 0,
      },
      cod_status: "pending_confirmation",
      confirmation_due_at: dueAt,
      already_completed: false,
    };
  });
}

// ---------------------------------------------------------------------------
// Session status
// ---------------------------------------------------------------------------
export async function buildSessionStatus(
  container: MedusaContainer,
  session: CheckoutSessionRow
): Promise<CheckoutSessionStatusResponse> {
  const ops = session.order_id
    ? await getOrderOperations(container, session.order_id).catch(() => null)
    : null;
  const method: PaymentMethod = session.payment_method === "cod" ? "cod" : "prepaid";
  return {
    checkout_session_id: session.id,
    status: session.status,
    payment_method: method,
    order_id: session.order_id,
    failure_reason: session.failure_reason,
    totals: totalsFromSession(session),
    cod_status:
      method === "cod"
        ? ((ops?.cod_status as CodStatus | undefined) ??
          (session.status === "confirmed" ? "pending_confirmation" : null))
        : null,
    expires_at: session.expires_at ? new Date(session.expires_at).toISOString() : null,
  };
}

// ---------------------------------------------------------------------------
// Guest order lookup
// ---------------------------------------------------------------------------
async function findOrderForLookup(
  container: MedusaContainer,
  orderIdInput: string
): Promise<any | null> {
  const query: any = container.resolve("query");
  const trimmed = orderIdInput.trim();
  if (/^\d+$/.test(trimmed)) {
    const { data } = await query.graph({
      entity: "order",
      fields: ["id"],
      filters: { display_id: Number(trimmed) },
    });
    const id = data?.[0]?.id;
    if (id) return retrieveOrderGraph(container, String(id));
  }
  return retrieveOrderGraph(container, trimmed);
}

function maskNotApplicable(value: unknown): string | null {
  if (value === undefined || value === null) return null;
  const text = String(value).trim();
  return text ? text : null;
}

export async function lookupGuestOrder(
  container: MedusaContainer,
  input: { orderId: string; email: string }
): Promise<OrderSummary> {
  const orderIdInput = input.orderId.trim();
  const email = input.email.trim().toLowerCase();
  const order = orderIdInput ? await findOrderForLookup(container, orderIdInput) : null;
  if (!order) {
    throw new CheckoutError("NOT_FOUND", "We couldn't find an order matching those details.");
  }
  const orderEmail = String(order.email ?? "").trim().toLowerCase();
  if (!email || orderEmail !== email) {
    // Same response for missing order and wrong email (no enumeration).
    throw new CheckoutError("NOT_FOUND", "We couldn't find an order matching those details.");
  }

  const orderId = String(order.id);
  const ops = await getOrderOperations(container, orderId);
  const session = await getSessionByOrderId(container, orderId).catch(() => null);
  const invoice = await findInvoiceForOrder(container, orderId);
  const method: PaymentMethod = (ops?.payment_method as PaymentMethod | undefined) ?? "prepaid";
  const codFeePaise = Number(ops?.cod_fee_paise ?? 0);
  const codAmountDuePaise = Number(ops?.cod_amount_due_paise ?? 0);

  const rawItems = Array.isArray(order.items) ? order.items : [];
  const realItemsList = rawItems.filter(
    (item: any) => item?.metadata?.klarone_line !== "cod_fee"
  );
  const items = realItemsList.map((item: any) => ({
    title: String(item.title ?? item.product_title ?? "Item"),
    variant_title: item.variant_title ?? null,
    quantity: Number(item.quantity) || 1,
    unit_price_paise: inrToPaise(item.unit_price),
    total_paise: inrToPaise(item.total),
    thumbnail: item.thumbnail ? String(item.thumbnail) : null,
  }));
  const itemTotalPaise = items.reduce((sum, item) => sum + item.total_paise, 0);
  const discountPaise = inrToPaise(order.discount_total);
  const shippingPaise = inrToPaise(order.shipping_total);
  const taxPaise = inrToPaise(order.tax_total);
  const grandTotalPaise = inrToPaise(order.total);
  const address = order.shipping_address;
  const shippingAddress = address
    ? {
        full_name: [address.first_name, address.last_name].filter(Boolean).join(" ").trim() || "Customer",
        phone: maskNotApplicable(address.phone),
        address_line1: String(address.address_1 ?? ""),
        address_line2: maskNotApplicable(address.address_2),
        city: maskNotApplicable(address.city),
        state: maskNotApplicable(address.province),
        pincode: maskNotApplicable(address.postal_code),
      }
    : null;

  return {
    order_id: orderId,
    display_id: order.display_id ?? null,
    status: String(order.status ?? "pending"),
    payment_method: method,
    payment_status: maskNotApplicable(order.payment_status) ?? (method === "cod" ? "not_applicable" : "captured"),
    cod_status: method === "cod" ? ((ops?.cod_status as CodStatus | undefined) ?? "pending_confirmation") : null,
    cod_fee_paise: codFeePaise,
    cod_amount_due_paise: codAmountDuePaise,
    items,
    item_total_paise: itemTotalPaise,
    discount_paise: discountPaise,
    shipping_paise: shippingPaise,
    tax_paise: taxPaise,
    grand_total_paise: grandTotalPaise,
    currency: String(order.currency_code ?? "inr").toUpperCase(),
    email: String(order.email ?? ""),
    shipping_address: shippingAddress,
    invoice: {
      available: Boolean(invoice),
      invoice_number: invoice?.invoice_number ?? null,
      url: invoice ? `/api/orders/${encodeURIComponent(orderId)}/invoice` : null,
    },
    tracking: {
      available: false,
      awb: null,
      courier: null,
      status: null,
    },
    created_at: new Date(order.created_at ?? (session?.completed_at ?? Date.now())).toISOString(),
  };
}

/** Re-exported for route usage convenience. */
export type { CheckoutConfig };
export { ensureShippingMethod };
