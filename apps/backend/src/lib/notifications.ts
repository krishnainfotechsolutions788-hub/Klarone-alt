import { randomUUID } from "node:crypto";
import type { MedusaContainer } from "@medusajs/framework/types";
import { formatInr } from "@klarone/shared";
import { getPg, rowsOf } from "./pg";
import { isProductionEnvironment } from "./checkout-config";

const RESEND_API = "https://api.resend.com/emails";

function escapeHtml(value: unknown): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export interface EmailOrderItem {
  title: string;
  variant_title?: string | null;
  quantity: number;
  total_paise: number;
}

export interface OrderEmailInput {
  orderId: string;
  displayId: string | number | null;
  email: string;
  customerName: string;
  items: EmailOrderItem[];
  paymentMethod: "prepaid" | "cod";
  grandTotalPaise: number;
  codFeePaise: number;
  codAmountDuePaise: number;
  paymentId?: string | null;
  shippingAddressLine?: string | null;
}

async function claimNotification(
  container: MedusaContainer,
  orderId: string,
  template: string,
  recipient: string
): Promise<string | null> {
  const pg = getPg(container);
  const id = `ntf_${randomUUID().replace(/-/g, "").slice(0, 24)}`;
  const rows = rowsOf<{ id: string }>(
    await pg.raw(
      `insert into "notification_log" (id, order_id, template, recipient, status)
       values (?, ?, ?, ?, 'pending')
       on conflict (order_id, template) do nothing
       returning id`,
      [id, orderId, template, recipient]
    )
  );
  return rows[0]?.id ?? null;
}

async function updateNotification(
  container: MedusaContainer,
  id: string,
  status: string,
  opts: { providerId?: string | null; error?: string | null; sent?: boolean } = {}
): Promise<void> {
  const pg = getPg(container);
  await pg.raw(
    `update "notification_log"
        set status = ?, provider_id = ?, error = ?, sent_at = ?, updated_at = now()
      where id = ?`,
    [
      status,
      opts.providerId ?? null,
      opts.error ? opts.error.slice(0, 500) : null,
      opts.sent ? new Date() : null,
      id,
    ]
  );
}

function renderItems(items: EmailOrderItem[]): string {
  return items
    .map(
      (item) => `<tr>
        <td style="padding:8px 0;border-bottom:1px solid #e5e7eb;">${escapeHtml(item.title)}${
          item.variant_title ? ` <span style="color:#4b5563;">(${escapeHtml(item.variant_title)})</span>` : ""
        } × ${item.quantity}</td>
        <td style="padding:8px 0;border-bottom:1px solid #e5e7eb;text-align:right;">${escapeHtml(
          formatInr(item.total_paise)
        )}</td>
      </tr>`
    )
    .join("");
}

function emailWrapper(title: string, bodyHtml: string): string {
  return `<!doctype html><html><body style="margin:0;background:#f7f5ef;font-family:Arial,Helvetica,sans-serif;color:#0b2a1b;">
    <div style="max-width:600px;margin:0 auto;padding:24px;">
      <div style="font-size:20px;font-weight:700;margin-bottom:16px;">Klarone</div>
      <div style="background:#ffffff;border-radius:12px;padding:24px;">
        <h1 style="font-size:20px;margin:0 0 16px;">${escapeHtml(title)}</h1>
        ${bodyHtml}
        <p style="margin-top:24px;color:#4b5563;font-size:13px;">Questions? Reply to this email or use your order lookup page with your order ID and email.</p>
      </div>
      <p style="color:#6b7280;font-size:12px;margin-top:16px;text-align:center;">Klarone · Refurbished laptops, chosen for how you'll use them.</p>
    </div>
  </body></html>`;
}

function buildOrderConfirmationHtml(input: OrderEmailInput): string {
  const summaryRows = [
    ["Item total", formatInr(Math.max(0, input.grandTotalPaise - input.codFeePaise))],
    ...(input.codFeePaise > 0 ? [["COD fee", formatInr(input.codFeePaise)]] : []),
    ["Order total", formatInr(input.grandTotalPaise)],
  ]
    .map(
      ([label, value]) =>
        `<tr><td style="padding:4px 0;color:#4b5563;">${escapeHtml(label)}</td><td style="padding:4px 0;text-align:right;">${escapeHtml(
          value
        )}</td></tr>`
    )
    .join("");
  const paymentBlock =
    input.paymentMethod === "cod"
      ? `<p style="background:#eef4ea;padding:12px;border-radius:8px;"><strong>Cash on Delivery:</strong> Pay ${escapeHtml(
          formatInr(input.codAmountDuePaise)
        )} to the courier when your laptop arrives. We will confirm your order shortly.</p>`
      : `<p style="background:#eef4ea;padding:12px;border-radius:8px;"><strong>Payment received.</strong> Paid ${escapeHtml(
          formatInr(input.grandTotalPaise)
        )} online. Your payment receipt is in a separate email.</p>`;
  return emailWrapper(
    `Order #${input.displayId ?? input.orderId} confirmed`,
    `<p>Hi ${escapeHtml(input.customerName || "there")},</p>
     <p>Thank you for your order. We're getting your refurbished laptop ready for dispatch.</p>
     ${paymentBlock}
     <table style="width:100%;border-collapse:collapse;margin-top:16px;">${renderItems(input.items)}</table>
     <table style="width:100%;border-collapse:collapse;margin-top:12px;">${summaryRows}</table>
     ${input.shippingAddressLine ? `<p style="margin-top:16px;color:#4b5563;"><strong>Shipping to:</strong><br/>${escapeHtml(input.shippingAddressLine)}</p>` : ""}
     <p style="margin-top:16px;"><strong>Order ID:</strong> ${escapeHtml(input.orderId)}</p>`
  );
}

function buildPaymentReceiptHtml(input: OrderEmailInput): string {
  return emailWrapper(
    `Payment receipt · Order #${input.displayId ?? input.orderId}`,
    `<p>Hi ${escapeHtml(input.customerName || "there")},</p>
     <p>We received your payment of <strong>${escapeHtml(formatInr(input.grandTotalPaise))}</strong> for order #${escapeHtml(
       input.displayId ?? input.orderId
     )}.</p>
     <table style="width:100%;border-collapse:collapse;margin-top:12px;">
       <tr><td style="padding:4px 0;color:#4b5563;">Order ID</td><td style="padding:4px 0;text-align:right;">${escapeHtml(input.orderId)}</td></tr>
       <tr><td style="padding:4px 0;color:#4b5563;">Payment ID</td><td style="padding:4px 0;text-align:right;">${escapeHtml(input.paymentId ?? "—")}</td></tr>
       <tr><td style="padding:4px 0;color:#4b5563;">Amount paid</td><td style="padding:4px 0;text-align:right;">${escapeHtml(formatInr(input.grandTotalPaise))}</td></tr>
       <tr><td style="padding:4px 0;color:#4b5563;">Method</td><td style="padding:4px 0;text-align:right;">Razorpay (online)</td></tr>
     </table>
     <p style="margin-top:16px;">Your GST invoice will be available from your order details once issued.</p>`
  );
}

async function sendViaProvider(
  container: MedusaContainer,
  logId: string,
  to: string,
  subject: string,
  html: string,
  label: string
): Promise<void> {
  const apiKey = process.env.RESEND_API_KEY?.trim();
  const from = process.env.RESEND_FROM_EMAIL?.trim() || "Klarone <orders@klarone.in>";
  if (!apiKey) {
    if (isProductionEnvironment()) {
      await updateNotification(container, logId, "failed", {
        error: "RESEND_API_KEY not configured",
      });
      console.error(`[notify] RESEND_API_KEY missing; skipped ${label} to ${to}`);
      return;
    }
    await updateNotification(container, logId, "mock", { providerId: "mock" });
    console.log(`[notify] mock email sent template=${label} to=${to} subject="${subject}"`);
    return;
  }
  try {
    const res = await fetch(RESEND_API, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({ from, to: [to], subject, html }),
    });
    const json = (await res.json().catch(() => ({}))) as any;
    if (!res.ok || !json?.id) {
      const message = json?.message ?? `Resend HTTP ${res.status}`;
      await updateNotification(container, logId, "failed", { error: message });
      console.error(`[notify] Resend failed for ${label} order=${to}: ${message}`);
      return;
    }
    await updateNotification(container, logId, "sent", {
      providerId: String(json.id),
      sent: true,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown Resend error";
    await updateNotification(container, logId, "failed", { error: message });
    console.error(`[notify] Resend error for ${label}:`, message);
  }
}

/**
 * Sends the order confirmation (all orders) and payment receipt (prepaid only)
 * exactly once per `(order_id, template)` using `notification_log` claims.
 * Never throws: email failures must not fail a placed order.
 */
export async function sendOrderEmails(
  container: MedusaContainer,
  input: OrderEmailInput
): Promise<void> {
  const templates: { template: string; subject: string; html: string }[] = [
    {
      template: "order_confirmation",
      subject: `Order #${input.displayId ?? input.orderId} confirmed — Klarone`,
      html: buildOrderConfirmationHtml(input),
    },
  ];
  if (input.paymentMethod === "prepaid") {
    templates.push({
      template: "payment_receipt",
      subject: `Payment receipt for order #${input.displayId ?? input.orderId} — Klarone`,
      html: buildPaymentReceiptHtml(input),
    });
  }
  for (const entry of templates) {
    try {
      const logId = await claimNotification(
        container,
        input.orderId,
        entry.template,
        input.email
      );
      if (!logId) continue; // already claimed/sent
      await sendViaProvider(
        container,
        logId,
        input.email,
        entry.subject,
        entry.html,
        entry.template
      );
    } catch (error) {
      console.error(`[notify] failed to process ${entry.template}`, error);
    }
  }
}

/** Notifies a customer that an auto-refund was initiated (no order was placed). */
export async function sendAutoRefundEmail(
  container: MedusaContainer,
  input: {
    referenceId: string;
    email: string;
    customerName?: string;
    amountPaise: number;
    reason: string;
    paymentId?: string | null;
  }
): Promise<void> {
  try {
    const logId = await claimNotification(
      container,
      `checkout:${input.referenceId}`,
      "payment_refunded",
      input.email
    );
    if (!logId) return;
    const html = emailWrapper(
      "Your payment has been refunded",
      `<p>Hi ${escapeHtml(input.customerName || "there")},</p>
       <p>We're sorry — we could not complete your order because ${escapeHtml(
         input.reason
       )}. A full refund of <strong>${escapeHtml(
         formatInr(input.amountPaise)
       )}</strong> has been initiated to your original payment method.</p>
       ${input.paymentId ? `<p><strong>Payment ID:</strong> ${escapeHtml(input.paymentId)}</p>` : ""}
       <p>Refunds typically reflect in 5–7 working days depending on your bank.</p>`
    );
    await sendViaProvider(
      container,
      logId,
      input.email,
      "Your Klarone payment has been refunded",
      html,
      "payment_refunded"
    );
  } catch (error) {
    console.error("[notify] auto-refund email failed", error);
  }
}

// ---------------------------------------------------------------------------
// Phase 6: GST invoice, account verification, password reset, post-purchase
// ---------------------------------------------------------------------------

export interface InvoiceEmailInput {
  orderId: string;
  displayId: string | number | null;
  email: string;
  invoiceNumber: string;
  invoiceDate: string;
  totalPaise: number;
  url: string;
  expiresAt: string;
}

function formatInvoiceEmailDate(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "Asia/Kolkata",
  }).format(date);
}

/** Sends the GST invoice link once per order (`invoice_available`). */
export async function sendInvoiceEmail(
  container: MedusaContainer,
  input: InvoiceEmailInput
): Promise<boolean> {
  try {
    const logId = await claimNotification(
      container,
      input.orderId,
      "invoice_available",
      input.email
    );
    if (!logId) return false;
    const linkExpires = formatInvoiceEmailDate(input.expiresAt);
    const html = emailWrapper(
      `Your GST invoice for order #${input.displayId ?? input.orderId}`,
      `<p>Hi there,</p>
       <p>Your GST invoice for order <strong>#${escapeHtml(input.displayId ?? input.orderId)}</strong> is ready.</p>
       <table style="width:100%;border-collapse:collapse;margin-top:12px;">
         <tr><td style="padding:4px 0;color:#4b5563;">Invoice number</td><td style="padding:4px 0;text-align:right;">${escapeHtml(input.invoiceNumber)}</td></tr>
         <tr><td style="padding:4px 0;color:#4b5563;">Invoice date</td><td style="padding:4px 0;text-align:right;">${escapeHtml(formatInvoiceEmailDate(input.invoiceDate))}</td></tr>
         <tr><td style="padding:4px 0;color:#4b5563;">Order total</td><td style="padding:4px 0;text-align:right;">${escapeHtml(formatInr(input.totalPaise))}</td></tr>
         <tr><td style="padding:4px 0;color:#4b5563;">Order ID</td><td style="padding:4px 0;text-align:right;">${escapeHtml(input.orderId)}</td></tr>
       </table>
       <p style="margin-top:20px;">
         <a href="${escapeHtml(input.url)}" style="display:inline-block;background:#0b2a1b;color:#ffffff;padding:10px 18px;border-radius:8px;text-decoration:none;font-weight:600;">Download invoice PDF</a>
       </p>
       <p style="color:#4b5563;font-size:13px;">This secure link expires on ${escapeHtml(linkExpires)}. You can always download a fresh copy from your <a href="${escapeHtml(
         process.env.KLARONE_STOREFRONT_URL || "http://localhost:3000"
       )}/account/orders" style="color:#0b2a1b;">account orders page</a>.</p>`
    );
    await sendViaProvider(
      container,
      logId,
      input.email,
      `GST invoice ${input.invoiceNumber} for order #${input.displayId ?? input.orderId} — Klarone`,
      html,
      "invoice_available"
    );
    return true;
  } catch (error) {
    console.error("[notify] invoice email failed", error);
    return false;
  }
}

export interface VerificationEmailInput {
  customerId: string;
  email: string;
  firstName?: string;
  url: string;
}

/** Sends the account email-verification link (24-hour signed token). */
export async function sendVerificationEmail(
  container: MedusaContainer,
  input: VerificationEmailInput
): Promise<boolean> {
  try {
    // A fresh key per request lets customers resend the verification link;
    // route-level rate limits bound how often this can happen.
    const logId = await claimNotification(
      container,
      `auth:verify:${input.customerId}:${randomUUID()}`,
      "email_verification",
      input.email
    );
    if (!logId) return false;
    const html = emailWrapper(
      "Confirm your email address",
      `<p>Hi ${escapeHtml(input.firstName || "there")},</p>
       <p>Welcome to Klarone. Please confirm your email address to finish setting up your account.</p>
       <p style="margin-top:20px;">
         <a href="${escapeHtml(input.url)}" style="display:inline-block;background:#0b2a1b;color:#ffffff;padding:10px 18px;border-radius:8px;text-decoration:none;font-weight:600;">Verify email address</a>
       </p>
       <p style="color:#4b5563;font-size:13px;">This link is valid for 24 hours. If you didn&apos;t create a Klarone account, you can ignore this email.</p>`
    );
    await sendViaProvider(
      container,
      logId,
      input.email,
      "Confirm your Klarone email address",
      html,
      "email_verification"
    );
    return true;
  } catch (error) {
    console.error("[notify] verification email failed", error);
    return false;
  }
}

export interface PasswordResetEmailInput {
  email: string;
  url: string;
}

/** Sends a 15-minute single-use password reset link. */
export async function sendPasswordResetEmail(
  container: MedusaContainer,
  input: PasswordResetEmailInput
): Promise<boolean> {
  try {
    const logId = await claimNotification(
      container,
      `auth:reset:${randomUUID()}`,
      "password_reset",
      input.email
    );
    if (!logId) return false;
    const html = emailWrapper(
      "Reset your Klarone password",
      `<p>Hi there,</p>
       <p>We received a request to reset the password for your Klarone account.</p>
       <p style="margin-top:20px;">
         <a href="${escapeHtml(input.url)}" style="display:inline-block;background:#0b2a1b;color:#ffffff;padding:10px 18px;border-radius:8px;text-decoration:none;font-weight:600;">Choose a new password</a>
       </p>
       <p style="color:#4b5563;font-size:13px;">This link can be used once and expires in 15 minutes. If you didn&apos;t ask for a reset, you can safely ignore this email — your password won&apos;t change.</p>`
    );
    await sendViaProvider(
      container,
      logId,
      input.email,
      "Reset your Klarone password",
      html,
      "password_reset"
    );
    return true;
  } catch (error) {
    console.error("[notify] password reset email failed", error);
    return false;
  }
}

export interface PostPurchaseRequestEmailInput {
  orderId: string;
  displayId: string | number | null;
  email: string;
  requestId: string;
  requestType: "cancel" | "return";
  reasonLabel: string;
  notes?: string | null;
}

/** Acknowledges a cancellation or return request (once per order + type). */
export async function sendPostPurchaseRequestEmail(
  container: MedusaContainer,
  input: PostPurchaseRequestEmailInput
): Promise<boolean> {
  const template =
    input.requestType === "cancel"
      ? "cancel_request_received"
      : "return_request_received";
  try {
    const logId = await claimNotification(container, input.orderId, template, input.email);
    if (!logId) return false;
    const title =
      input.requestType === "cancel"
        ? "We've received your cancellation request"
        : "We've received your return request";
    const body =
      input.requestType === "cancel"
        ? `<p>We&apos;ve received your request to cancel order <strong>#${escapeHtml(input.displayId ?? input.orderId)}</strong>. Our team will review it and email you with the outcome. Orders can only be cancelled before they are dispatched.</p>`
        : `<p>We&apos;ve received your return request for order <strong>#${escapeHtml(input.displayId ?? input.orderId)}</strong>. Our team will review it and email you with the next steps (pickup and refund).</p>`;
    const html = emailWrapper(
      title,
      `<p>Hi there,</p>
       ${body}
       <table style="width:100%;border-collapse:collapse;margin-top:12px;">
         <tr><td style="padding:4px 0;color:#4b5563;">Request ID</td><td style="padding:4px 0;text-align:right;">${escapeHtml(input.requestId)}</td></tr>
         <tr><td style="padding:4px 0;color:#4b5563;">Order</td><td style="padding:4px 0;text-align:right;">#${escapeHtml(input.displayId ?? input.orderId)}</td></tr>
         <tr><td style="padding:4px 0;color:#4b5563;">Reason</td><td style="padding:4px 0;text-align:right;">${escapeHtml(input.reasonLabel)}</td></tr>
         <tr><td style="padding:4px 0;color:#4b5563;">Status</td><td style="padding:4px 0;text-align:right;">Requested</td></tr>
       </table>
       ${input.notes ? `<p style="margin-top:12px;color:#4b5563;"><strong>Your notes:</strong><br/>${escapeHtml(input.notes)}</p>` : ""}
       <p style="margin-top:16px;">You can track the status from your <a href="${escapeHtml(
         process.env.KLARONE_STOREFRONT_URL || "http://localhost:3000"
       )}/account/orders/${escapeHtml(input.orderId)}" style="color:#0b2a1b;">order details page</a>.</p>`
    );
    await sendViaProvider(
      container,
      logId,
      input.email,
      `${title} — Order #${input.displayId ?? input.orderId} — Klarone`,
      html,
      template
    );
    return true;
  } catch (error) {
    console.error("[notify] post-purchase request email failed", error);
    return false;
  }
}

// ---------------------------------------------------------------------------
// Phase 7: staff invite, shipment updates, refunds/credit notes, request
// decisions and cancellation emails
// ---------------------------------------------------------------------------

export interface StaffInviteEmailInput {
  inviteId: string;
  email: string;
  roleLabel: string;
  inviteUrl: string;
  expiresAt: Date | string;
  tokenHash: string;
}

/** Sends (or re-sends) a staff invite link. Each token sends exactly once. */
export async function sendStaffInviteEmail(
  container: MedusaContainer,
  input: StaffInviteEmailInput
): Promise<boolean> {
  try {
    const template = `staff_invite:${input.tokenHash.slice(0, 16)}`;
    const logId = await claimNotification(container, `staff:${input.inviteId}`, template, input.email);
    if (!logId) return false;
    const expires = new Date(input.expiresAt);
    const expiresLabel = Number.isNaN(expires.getTime())
      ? String(input.expiresAt)
      : expires.toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" });
    const html = emailWrapper(
      "You're invited to the Klarone admin",
      `<p>Hi,</p>
       <p>You have been invited to join the Klarone admin as <strong>${escapeHtml(input.roleLabel)}</strong>.</p>
       <p style="margin-top:20px;">
         <a href="${escapeHtml(input.inviteUrl)}" style="display:inline-block;background:#0b2a1b;color:#ffffff;padding:10px 18px;border-radius:8px;text-decoration:none;font-weight:600;">Set your password</a>
       </p>
       <p style="color:#4b5563;font-size:13px;">This single-use link expires on ${escapeHtml(expiresLabel)}. If you weren't expecting this invitation, you can ignore this email.</p>`
    );
    await sendViaProvider(
      container,
      logId,
      input.email,
      `Invitation to Klarone admin (${input.roleLabel})`,
      html,
      "staff_invite"
    );
    return true;
  } catch (error) {
    console.error("[notify] staff invite email failed", error);
    return false;
  }
}

export interface ShipmentUpdateEmailInput {
  orderId: string;
  displayId: string | number | null;
  email: string;
  template: "order_shipped" | "order_delivered";
  courier?: string | null;
  awb?: string | null;
  trackingUrl?: string | null;
}

export async function sendShipmentUpdateEmail(
  container: MedusaContainer,
  input: ShipmentUpdateEmailInput
): Promise<boolean> {
  try {
    const logId = await claimNotification(container, input.orderId, input.template, input.email);
    if (!logId) return false;
    const shipped = input.template === "order_shipped";
    const title = shipped
      ? `Your order #${input.displayId ?? input.orderId} has shipped`
      : `Your order #${input.displayId ?? input.orderId} was delivered`;
    const body = shipped
      ? `<p>Hi there,</p>
         <p>Good news — your refurbished laptop is on its way.</p>
         <table style="width:100%;border-collapse:collapse;margin-top:12px;">
           ${input.courier ? `<tr><td style="padding:4px 0;color:#4b5563;">Courier</td><td style="padding:4px 0;text-align:right;">${escapeHtml(input.courier)}</td></tr>` : ""}
           ${input.awb ? `<tr><td style="padding:4px 0;color:#4b5563;">Tracking (AWB)</td><td style="padding:4px 0;text-align:right;">${escapeHtml(input.awb)}</td></tr>` : ""}
           <tr><td style="padding:4px 0;color:#4b5563;">Order</td><td style="padding:4px 0;text-align:right;">#${escapeHtml(input.displayId ?? input.orderId)}</td></tr>
         </table>
         ${input.trackingUrl ? `<p style="margin-top:16px;"><a href="${escapeHtml(input.trackingUrl)}" style="display:inline-block;background:#0b2a1b;color:#ffffff;padding:10px 18px;border-radius:8px;text-decoration:none;font-weight:600;">Track your order</a></p>` : ""}`
      : `<p>Hi there,</p>
         <p>Your order <strong>#${escapeHtml(input.displayId ?? input.orderId)}</strong> has been delivered. We hope you love your laptop!</p>
         <p>If something isn't right, you can request a return from your order page within the returns window.</p>`;
    const html = emailWrapper(title, body);
    await sendViaProvider(
      container,
      logId,
      input.email,
      `${title} — Klarone`,
      html,
      input.template
    );
    return true;
  } catch (error) {
    console.error("[notify] shipment update email failed", error);
    return false;
  }
}

export interface RefundProcessedEmailInput {
  orderId: string;
  displayId: string | number | null;
  email: string;
  refundId: string;
  amountPaise: number;
  method: "razorpay" | "cod_bank_transfer";
  payoutReference?: string | null;
  reason?: string | null;
}

export async function sendRefundProcessedEmail(
  container: MedusaContainer,
  input: RefundProcessedEmailInput
): Promise<boolean> {
  try {
    const template = `refund_processed:${input.refundId}`;
    const logId = await claimNotification(container, input.orderId, template, input.email);
    if (!logId) return false;
    const methodLabel =
      input.method === "razorpay"
        ? "Razorpay (original payment method)"
        : "Bank transfer / UPI payout";
    const html = emailWrapper(
      `Refund processed for order #${input.displayId ?? input.orderId}`,
      `<p>Hi there,</p>
       <p>We've processed a refund of <strong>${escapeHtml(formatInr(input.amountPaise))}</strong> for your order <strong>#${escapeHtml(input.displayId ?? input.orderId)}</strong>.</p>
       <table style="width:100%;border-collapse:collapse;margin-top:12px;">
         <tr><td style="padding:4px 0;color:#4b5563;">Refund reference</td><td style="padding:4px 0;text-align:right;">${escapeHtml(input.refundId)}</td></tr>
         <tr><td style="padding:4px 0;color:#4b5563;">Method</td><td style="padding:4px 0;text-align:right;">${escapeHtml(methodLabel)}</td></tr>
         ${input.payoutReference ? `<tr><td style="padding:4px 0;color:#4b5563;">Payout reference</td><td style="padding:4px 0;text-align:right;">${escapeHtml(input.payoutReference)}</td></tr>` : ""}
         ${input.reason ? `<tr><td style="padding:4px 0;color:#4b5563;">Reason</td><td style="padding:4px 0;text-align:right;">${escapeHtml(input.reason)}</td></tr>` : ""}
         <tr><td style="padding:4px 0;color:#4b5563;">Amount</td><td style="padding:4px 0;text-align:right;">${escapeHtml(formatInr(input.amountPaise))}</td></tr>
       </table>
       <p style="color:#4b5563;font-size:13px;margin-top:16px;">Bank/UPI transfers can take 2–5 working days to reflect. Razorpay refunds usually reflect in 5–7 working days.</p>`
    );
    await sendViaProvider(
      container,
      logId,
      input.email,
      `Refund of ${formatInr(input.amountPaise)} processed — Order #${input.displayId ?? input.orderId} — Klarone`,
      html,
      "refund_processed"
    );
    return true;
  } catch (error) {
    console.error("[notify] refund processed email failed", error);
    return false;
  }
}

export interface CreditNoteEmailInput {
  orderId: string;
  displayId: string | number | null;
  email: string;
  creditNoteNumber: string;
  creditNoteId: string;
  amountPaise: number;
  reason: string;
  pdfUrl?: string | null;
}

export async function sendCreditNoteEmail(
  container: MedusaContainer,
  input: CreditNoteEmailInput
): Promise<boolean> {
  try {
    const template = `credit_note:${input.creditNoteNumber}`;
    const logId = await claimNotification(container, input.orderId, template, input.email);
    if (!logId) return false;
    const html = emailWrapper(
      `Credit note ${input.creditNoteNumber} for order #${input.displayId ?? input.orderId}`,
      `<p>Hi there,</p>
       <p>A GST credit note has been issued for your order <strong>#${escapeHtml(input.displayId ?? input.orderId)}</strong>.</p>
       <table style="width:100%;border-collapse:collapse;margin-top:12px;">
         <tr><td style="padding:4px 0;color:#4b5563;">Credit note number</td><td style="padding:4px 0;text-align:right;">${escapeHtml(input.creditNoteNumber)}</td></tr>
         <tr><td style="padding:4px 0;color:#4b5563;">Reason</td><td style="padding:4px 0;text-align:right;">${escapeHtml(input.reason)}</td></tr>
         <tr><td style="padding:4px 0;color:#4b5563;">Amount</td><td style="padding:4px 0;text-align:right;">${escapeHtml(formatInr(input.amountPaise))}</td></tr>
       </table>
       ${input.pdfUrl ? `<p style="margin-top:20px;"><a href="${escapeHtml(input.pdfUrl)}" style="display:inline-block;background:#0b2a1b;color:#ffffff;padding:10px 18px;border-radius:8px;text-decoration:none;font-weight:600;">Download credit note PDF</a></p>` : ""}`
    );
    await sendViaProvider(
      container,
      logId,
      input.email,
      `Credit note ${input.creditNoteNumber} — Order #${input.displayId ?? input.orderId} — Klarone`,
      html,
      "credit_note_issued"
    );
    return true;
  } catch (error) {
    console.error("[notify] credit note email failed", error);
    return false;
  }
}

export interface PostPurchaseDecisionEmailInput {
  orderId: string;
  displayId: string | number | null;
  email: string;
  requestId: string;
  requestType: "cancel" | "return";
  status: string;
  note?: string | null;
  refundAmountPaise?: number | null;
}

const REQUEST_STATUS_COPY: Record<string, { title: string; body: string }> = {
  approved: {
    title: "Your request was approved",
    body: "Our team has approved your request. We'll guide you through the next step (pickup for returns or refund processing for cancellations).",
  },
  rejected: {
    title: "Update on your request",
    body: "After reviewing your request, our team is unable to approve it. If you have questions, reply to this email and we'll help.",
  },
  received: {
    title: "We've received the returned item",
    body: "We've received the returned item. Our team will now process your refund.",
  },
  refunded: {
    title: "Your refund has been processed",
    body: "Your refund for this request has been processed. It should reflect in your account within 2–7 working days depending on the payment method.",
  },
  closed: {
    title: "Your request has been closed",
    body: "This request has been completed and closed. Thank you for shopping with Klarone.",
  },
};

export async function sendPostPurchaseDecisionEmail(
  container: MedusaContainer,
  input: PostPurchaseDecisionEmailInput
): Promise<boolean> {
  const copy = REQUEST_STATUS_COPY[input.status];
  if (!copy) return false;
  try {
    const template = `${input.requestType}_request_status:${input.requestId}:${input.status}`;
    const logId = await claimNotification(container, input.orderId, template, input.email);
    if (!logId) return false;
    const label = input.requestType === "cancel" ? "cancellation" : "return";
    const html = emailWrapper(
      `${copy.title} — ${label} request for order #${input.displayId ?? input.orderId}`,
      `<p>Hi there,</p>
       <p>${escapeHtml(copy.body)}</p>
       <table style="width:100%;border-collapse:collapse;margin-top:12px;">
         <tr><td style="padding:4px 0;color:#4b5563;">Request ID</td><td style="padding:4px 0;text-align:right;">${escapeHtml(input.requestId)}</td></tr>
         <tr><td style="padding:4px 0;color:#4b5563;">Order</td><td style="padding:4px 0;text-align:right;">#${escapeHtml(input.displayId ?? input.orderId)}</td></tr>
         <tr><td style="padding:4px 0;color:#4b5563;">Status</td><td style="padding:4px 0;text-align:right;">${escapeHtml(input.status)}</td></tr>
         ${typeof input.refundAmountPaise === "number" ? `<tr><td style="padding:4px 0;color:#4b5563;">Refund amount</td><td style="padding:4px 0;text-align:right;">${escapeHtml(formatInr(input.refundAmountPaise))}</td></tr>` : ""}
       </table>
       ${input.note ? `<p style="margin-top:12px;color:#4b5563;"><strong>Note from our team:</strong><br/>${escapeHtml(input.note)}</p>` : ""}`
    );
    await sendViaProvider(
      container,
      logId,
      input.email,
      `${copy.title} — Order #${input.displayId ?? input.orderId} — Klarone`,
      html,
      template
    );
    return true;
  } catch (error) {
    console.error("[notify] post-purchase decision email failed", error);
    return false;
  }
}

export interface OrderCancelledEmailInput {
  orderId: string;
  displayId: string | number | null;
  email: string;
  reason?: string | null;
  paymentMethod: "prepaid" | "cod";
  refundAmountPaise?: number | null;
}

export async function sendOrderCancelledEmail(
  container: MedusaContainer,
  input: OrderCancelledEmailInput
): Promise<boolean> {
  try {
    const logId = await claimNotification(container, input.orderId, "order_cancelled", input.email);
    if (!logId) return false;
    const refundLine =
      input.paymentMethod === "prepaid" && typeof input.refundAmountPaise === "number"
        ? `<p>A refund of <strong>${escapeHtml(formatInr(input.refundAmountPaise))}</strong> will be processed to your original payment method.</p>`
        : "";
    const html = emailWrapper(
      `Order #${input.displayId ?? input.orderId} cancelled`,
      `<p>Hi there,</p>
       <p>Your order <strong>#${escapeHtml(input.displayId ?? input.orderId)}</strong> has been cancelled.</p>
       ${input.reason ? `<p><strong>Reason:</strong> ${escapeHtml(input.reason)}</p>` : ""}
       ${refundLine}`
    );
    await sendViaProvider(
      container,
      logId,
      input.email,
      `Order #${input.displayId ?? input.orderId} cancelled — Klarone`,
      html,
      "order_cancelled"
    );
    return true;
  } catch (error) {
    console.error("[notify] order cancelled email failed", error);
    return false;
  }
}
