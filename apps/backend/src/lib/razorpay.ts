import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { CheckoutError } from "./api";
import { getCheckoutConfig, isProductionEnvironment } from "./checkout-config";

const RAZORPAY_API = "https://api.razorpay.com/v1";
const MOCK_PAYMENT_SECRET = "klarone_mock_razorpay_secret";
const MOCK_WEBHOOK_SECRET = "klarone_mock_webhook_secret";

export interface RazorpayOrder {
  id: string;
  amount: number;
  currency: string;
  receipt: string;
  status: string;
  mock: boolean;
}

function authHeader(): string {
  const keyId = process.env.RAZORPAY_KEY_ID?.trim() ?? "";
  const keySecret = process.env.RAZORPAY_KEY_SECRET?.trim() ?? "";
  return `Basic ${Buffer.from(`${keyId}:${keySecret}`).toString("base64")}`;
}

function assertRealConfigured(): void {
  if (
    !process.env.RAZORPAY_KEY_ID?.trim() ||
    !process.env.RAZORPAY_KEY_SECRET?.trim()
  ) {
    throw new CheckoutError(
      "SERVICE_UNAVAILABLE",
      "Online payments are temporarily unavailable. Please try Cash on Delivery or retry shortly."
    );
  }
}

export async function createRazorpayOrder(input: {
  amountPaise: number;
  receipt: string;
  notes?: Record<string, string>;
}): Promise<RazorpayOrder> {
  if (!Number.isInteger(input.amountPaise) || input.amountPaise <= 0) {
    throw new CheckoutError("VALIDATION_ERROR", "Order amount must be a positive integer.");
  }
  const config = getCheckoutConfig();
  if (config.razorpayMock) {
    return {
      id: `order_mock_${randomBytes(8).toString("hex")}`,
      amount: input.amountPaise,
      currency: "INR",
      receipt: input.receipt,
      status: "created",
      mock: true,
    };
  }
  assertRealConfigured();
  let res: Response;
  try {
    res = await fetch(`${RAZORPAY_API}/orders`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: authHeader(),
      },
      body: JSON.stringify({
        amount: input.amountPaise,
        currency: "INR",
        receipt: input.receipt.slice(0, 40),
        notes: input.notes ?? {},
        payment_capture: 1,
      }),
    });
  } catch (error) {
    console.error("[razorpay] order create network error", error);
    throw new CheckoutError(
      "SERVICE_UNAVAILABLE",
      "Online payments are temporarily unavailable. Please try again or use Cash on Delivery."
    );
  }
  const json = (await res.json().catch(() => ({}))) as any;
  if (!res.ok || !json?.id) {
    console.error("[razorpay] order create failed", res.status, json?.error?.description);
    throw new CheckoutError(
      "SERVICE_UNAVAILABLE",
      "Online payments are temporarily unavailable. Please try again or use Cash on Delivery."
    );
  }
  return {
    id: String(json.id),
    amount: Number(json.amount ?? input.amountPaise),
    currency: String(json.currency ?? "INR"),
    receipt: String(json.receipt ?? input.receipt),
    status: String(json.status ?? "created"),
    mock: false,
  };
}

export function mockPaymentSignature(orderId: string, paymentId: string): string {
  return createHmac("sha256", MOCK_PAYMENT_SECRET)
    .update(`${orderId}|${paymentId}`)
    .digest("hex");
}

function safeHexEqual(expectedHex: string, providedHex: string): boolean {
  if (!expectedHex || !providedHex) return false;
  const a = Buffer.from(expectedHex, "utf8");
  const b = Buffer.from(providedHex, "utf8");
  return a.length === b.length && timingSafeEqual(a, b);
}

export function verifyCheckoutSignature(input: {
  orderId: string;
  paymentId: string;
  signature: string;
  mock?: boolean;
}): boolean {
  const config = getCheckoutConfig();
  if (config.razorpayMock) {
    if (!input.orderId.startsWith("order_mock_")) return false;
    if (!input.paymentId.startsWith("pay_mock_")) return false;
    const expected = mockPaymentSignature(input.orderId, input.paymentId);
    return safeHexEqual(expected, input.signature);
  }
  const secret = process.env.RAZORPAY_KEY_SECRET?.trim();
  if (!secret) return false;
  const expected = createHmac("sha256", secret)
    .update(`${input.orderId}|${input.paymentId}`)
    .digest("hex");
  return safeHexEqual(expected, input.signature);
}

export function verifyWebhookSignature(rawBody: Buffer | string, signature: string): boolean {
  const bodyBuffer = Buffer.isBuffer(rawBody) ? rawBody : Buffer.from(rawBody, "utf8");
  let secret = process.env.RAZORPAY_WEBHOOK_SECRET?.trim() ?? "";
  if (!secret && !isProductionEnvironment()) secret = MOCK_WEBHOOK_SECRET;
  if (!secret || !signature) return false;
  const expected = createHmac("sha256", secret).update(bodyBuffer).digest("hex");
  return safeHexEqual(expected, signature);
}

export async function refundRazorpayPayment(input: {
  paymentId: string;
  amountPaise: number;
  reason?: string;
  notes?: Record<string, string>;
}): Promise<{ id: string; status: string; mock: boolean }> {
  const config = getCheckoutConfig();
  if (config.razorpayMock || input.paymentId.startsWith("pay_mock_")) {
    return {
      id: `rfnd_mock_${randomBytes(8).toString("hex")}`,
      status: "processed",
      mock: true,
    };
  }
  assertRealConfigured();
  let res: Response;
  try {
    res = await fetch(
      `${RAZORPAY_API}/payments/${encodeURIComponent(input.paymentId)}/refund`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: authHeader(),
        },
        body: JSON.stringify({
          amount: input.amountPaise,
          notes: {
            reason: input.reason ?? "auto_refund",
            ...(input.notes ?? {}),
          },
        }),
      }
    );
  } catch (error) {
    console.error("[razorpay] refund network error", error);
    throw new CheckoutError(
      "SERVICE_UNAVAILABLE",
      "Automatic refund could not be initiated. Our team has been notified."
    );
  }
  const json = (await res.json().catch(() => ({}))) as any;
  if (!res.ok || !json?.id) {
    console.error("[razorpay] refund failed", res.status, json?.error?.description);
    throw new CheckoutError(
      "SERVICE_UNAVAILABLE",
      "Automatic refund could not be initiated. Our team has been notified."
    );
  }
  return { id: String(json.id), status: String(json.status ?? "processed"), mock: false };
}

/** Deterministic mock webhook signature for local/staging tests (non-production). */
export function mockWebhookSignature(rawBody: Buffer | string): string {
  return createHmac("sha256", MOCK_WEBHOOK_SECRET).update(rawBody).digest("hex");
}
