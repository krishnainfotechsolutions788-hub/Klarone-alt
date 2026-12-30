import type { ReactNode } from "react";
import {
  CheckCircle2,
  Clock,
  Download,
  FileText,
  MapPin,
  Package,
  ShoppingBag,
  Truck,
  XCircle,
} from "lucide-react";
import { formatInr, type CodStatus, type OrderSummary } from "@klarone/shared";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";

const COD_STATUS_LABELS: Record<CodStatus, string> = {
  not_applicable: "Not applicable",
  pending_confirmation: "Awaiting confirmation",
  confirmed: "Confirmed",
  shipped: "Shipped",
  delivered: "Delivered",
  remittance_pending: "Payment being settled",
  settled: "Settled",
  rto: "Returned to origin",
  cancelled: "Cancelled",
};

export function orderStatusLabel(order: OrderSummary): string {
  if (order.payment_method === "cod" && order.cod_status) {
    return COD_STATUS_LABELS[order.cod_status] ?? order.cod_status;
  }
  if (order.status === "canceled") return "Cancelled";
  if (order.payment_method === "prepaid") {
    if (order.payment_status === "captured" || order.payment_status === "paid" || order.payment_status === "authorized") {
      return "Payment received";
    }
    if (order.payment_status === "refunded") return "Refunded";
  }
  if (order.status === "completed") return "Confirmed";
  return "Processing";
}

export function orderStatusTone(order: OrderSummary): "success" | "warning" | "danger" {
  if (order.status === "canceled") return "danger";
  if (order.payment_method === "prepaid" && order.payment_status === "refunded") return "danger";
  if (
    order.payment_method === "cod" &&
    (order.cod_status === "pending_confirmation" ||
      order.cod_status === "not_applicable" ||
      order.cod_status === null)
  ) {
    return "warning";
  }
  if (
    order.payment_method === "prepaid" &&
    order.payment_status !== "captured" &&
    order.payment_status !== "paid" &&
    order.payment_status !== "authorized"
  ) {
    return "warning";
  }
  return "success";
}

function formatDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(date);
}

export function OrderSummaryCard({
  order,
  invoiceAction,
}: {
  order: OrderSummary;
  /** Optional client-side invoice control (signed URL fetch) replacing the default link. */
  invoiceAction?: ReactNode;
}) {
  const tone = orderStatusTone(order);
  const statusText = orderStatusLabel(order);
  const payableOnDelivery =
    order.payment_method === "cod" &&
    order.cod_amount_due_paise > 0 &&
    order.status !== "canceled" &&
    order.cod_status !== "delivered" &&
    order.cod_status !== "settled" &&
    order.cod_status !== "cancelled";
  const address = order.shipping_address;

  return (
    <Card>
      <CardHeader className="border-b border-border pb-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <CardTitle className="font-heading text-xl text-forest-950">
              Order #{order.display_id ?? order.order_id}
            </CardTitle>
            <p className="mt-1 text-xs text-forest-600">
              Placed on {formatDate(order.created_at)}
            </p>
            <p className="mt-0.5 font-mono text-[11px] text-forest-500">
              Order ID: {order.order_id}
            </p>
          </div>
          <Badge
            variant={tone === "success" ? "lime" : tone === "danger" ? "destructive" : "sage"}
            className="gap-1.5 py-1 text-xs"
          >
            {tone === "success" ? (
              <CheckCircle2 className="h-3.5 w-3.5" />
            ) : tone === "danger" ? (
              <XCircle className="h-3.5 w-3.5" />
            ) : (
              <Clock className="h-3.5 w-3.5" />
            )}
            {statusText}
          </Badge>
        </div>
      </CardHeader>

      <CardContent className="space-y-6 p-5 sm:p-6">
        {order.status === "canceled" ? (
          <div className="rounded-xl border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm text-destructive">
            This order was cancelled. If you were charged, any captured amount is
            refunded to your original payment method.
          </div>
        ) : order.payment_method === "cod" &&
          (order.cod_status === "pending_confirmation" || order.cod_status === null || order.cod_status === "not_applicable") ? (
          <div className="flex items-start gap-2 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">
            <Clock className="mt-0.5 h-4 w-4 shrink-0" />
            <div>
              <p className="font-medium">Your COD order is awaiting confirmation.</p>
              <p className="mt-1 text-xs">
                Our team will call or email you to confirm your Cash on Delivery
                order. Unconfirmed orders are cancelled automatically. Please keep{" "}
                <span className="font-semibold">
                  {formatInr(order.cod_amount_due_paise || order.grand_total_paise)}
                </span>{" "}
                ready on delivery.
              </p>
            </div>
          </div>
        ) : order.payment_method === "prepaid" &&
          order.payment_status !== "captured" &&
          order.payment_status !== "paid" &&
          order.payment_status !== "authorized" &&
          order.payment_status !== "refunded" ? (
          <div className="flex items-start gap-2 rounded-xl border border-sage-200 bg-sage-50 px-4 py-3 text-sm text-forest-800">
            <Clock className="mt-0.5 h-4 w-4 shrink-0" />
            <div>
              <p className="font-medium">Payment confirmation is in progress.</p>
              <p className="mt-1 text-xs">
                We&apos;ll email you as soon as your payment is confirmed. You can
                safely refresh this page.
              </p>
            </div>
          </div>
        ) : (
          <div className="flex items-start gap-2 rounded-xl border border-sage-200 bg-sage-50 px-4 py-3 text-sm text-forest-800">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
            <div>
              <p className="font-medium">
                {order.payment_method === "prepaid"
                  ? "Payment received — your order is confirmed."
                  : "Your order is confirmed."}
              </p>
              <p className="mt-1 text-xs">
                {payableOnDelivery
                  ? `Pay ${formatInr(order.cod_amount_due_paise)} in cash when your laptop arrives.`
                  : "A confirmation email has been sent to " + order.email + "."}
              </p>
            </div>
          </div>
        )}

        {/* Items */}
        <section>
          <h3 className="mb-3 flex items-center gap-1.5 text-sm font-semibold text-forest-950">
            <Package className="h-4 w-4" /> Items
          </h3>
          <ul className="divide-y divide-border rounded-xl border border-border bg-white">
            {order.items.map((item, index) => (
              <li key={`${item.title}-${index}`} className="flex items-start justify-between gap-3 p-3">
                <div className="flex min-w-0 items-start gap-3">
                  <div className="flex h-12 w-16 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-sage-200 bg-sage-100">
                    {item.thumbnail ? (
                      // Thumbnail is an R2-hosted product image; plain img keeps this
                      // presentational card usable in any client context.
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={item.thumbnail}
                        alt={item.title}
                        className="h-full w-full object-contain p-1"
                      />
                    ) : (
                      <ShoppingBag className="h-4 w-4 text-forest-500" />
                    )}
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-forest-950">{item.title}</p>
                    {item.variant_title && (
                      <p className="text-xs text-forest-600">{item.variant_title}</p>
                    )}
                    <p className="text-xs text-forest-600">
                      Qty {item.quantity} × {formatInr(item.unit_price_paise)}
                    </p>
                  </div>
                </div>
                <span className="text-sm font-semibold text-forest-950">
                  {formatInr(item.total_paise)}
                </span>
              </li>
            ))}
          </ul>
        </section>

        {/* Totals + address */}
        <div className="grid gap-6 sm:grid-cols-2">
          <div>
            <h3 className="mb-3 text-sm font-semibold text-forest-950">Payment summary</h3>
            <dl className="space-y-2 text-sm">
              <div className="flex justify-between">
                <dt className="text-forest-700">Items</dt>
                <dd className="font-medium text-forest-950">{formatInr(order.item_total_paise)}</dd>
              </div>
              {order.discount_paise > 0 && (
                <div className="flex justify-between">
                  <dt className="text-forest-700">Discount</dt>
                  <dd className="font-medium text-forest-950">
                    −{formatInr(order.discount_paise)}
                  </dd>
                </div>
              )}
              <div className="flex justify-between">
                <dt className="text-forest-700">Delivery</dt>
                <dd className="font-medium text-forest-950">
                  {order.shipping_paise === 0 ? "Free" : formatInr(order.shipping_paise)}
                </dd>
              </div>
              {order.cod_fee_paise > 0 && (
                <div className="flex justify-between">
                  <dt className="text-forest-700">COD fee</dt>
                  <dd className="font-medium text-forest-950">
                    {formatInr(order.cod_fee_paise)}
                  </dd>
                </div>
              )}
              {order.tax_paise > 0 && (
                <div className="flex justify-between text-xs text-forest-500">
                  <dt>Includes GST</dt>
                  <dd>{formatInr(order.tax_paise)}</dd>
                </div>
              )}
              <div className="flex justify-between border-t border-border pt-2 text-base">
                <dt className="font-semibold text-forest-950">Order total</dt>
                <dd className="font-heading font-bold text-forest-950">
                  {formatInr(order.grand_total_paise)}
                </dd>
              </div>
              <div className="flex justify-between rounded-lg bg-sage-50 px-3 py-2 text-xs">
                <dt className="text-forest-700">
                  {order.payment_method === "cod" ? "Payment mode" : "Paid online"}
                </dt>
                <dd className="font-semibold text-forest-950">
                  {order.payment_method === "cod"
                    ? `COD • ${formatInr(order.cod_amount_due_paise)} due`
                    : formatInr(order.grand_total_paise)}
                </dd>
              </div>
            </dl>
          </div>

          <div>
            <h3 className="mb-3 text-sm font-semibold text-forest-950">Delivery address</h3>
            {address ? (
              <address className="flex items-start gap-2 text-sm not-italic text-forest-700">
                <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-forest-600" />
                <span>
                  <span className="block font-medium text-forest-950">{address.full_name}</span>
                  <span className="block">{address.address_line1}</span>
                  {address.address_line2 && <span className="block">{address.address_line2}</span>}
                  <span className="block">
                    {[address.city, address.state, address.pincode].filter(Boolean).join(", ")}
                  </span>
                  {address.phone && <span className="mt-1 block text-xs">{address.phone}</span>}
                </span>
              </address>
            ) : (
              <p className="text-sm text-forest-600">Address is not available.</p>
            )}
            <p className="mt-3 text-xs text-forest-500">Confirmation email: {order.email}</p>
          </div>
        </div>

        {/* Invoice + tracking placeholders */}
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="rounded-xl border border-sage-200 bg-white p-4">
            <p className="flex items-center gap-2 text-sm font-medium text-forest-950">
              <FileText className="h-4 w-4 text-forest-600" /> GST invoice
            </p>
            {invoiceAction !== undefined ? (
              invoiceAction
            ) : order.invoice.available && order.invoice.invoice_number ? (
              <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs text-forest-700">
                <span>
                  Invoice {order.invoice.invoice_number}
                  {order.invoice.url ? " is ready." : " has been generated."}
                </span>
                {order.invoice.url ? (
                  <a
                    href={order.invoice.url}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 font-medium text-forest-950 underline"
                  >
                    <Download className="h-3.5 w-3.5" /> Download
                  </a>
                ) : (
                  <span className="inline-flex items-center gap-1 rounded-full bg-sage-100 px-2 py-0.5 font-medium">
                    <Download className="h-3.5 w-3.5" /> Download coming soon
                  </span>
                )}
              </div>
            ) : (
              <p className="mt-2 text-xs text-forest-600">
                Your GST invoice will be generated after your order is confirmed and
                available here and by email.
              </p>
            )}
          </div>
          <div className="rounded-xl border border-sage-200 bg-white p-4">
            <p className="flex items-center gap-2 text-sm font-medium text-forest-950">
              <Truck className="h-4 w-4 text-forest-600" /> Tracking
            </p>
            {order.tracking.available ? (
              <p className="mt-2 text-xs text-forest-700">
                {order.tracking.courier ?? "Courier"}
                {order.tracking.awb ? ` · AWB ${order.tracking.awb}` : ""}
                {order.tracking.status ? ` · ${order.tracking.status}` : ""}
              </p>
            ) : (
              <p className="mt-2 text-xs text-forest-600">
                Tracking details will appear here and in your email once your laptop
                ships.
              </p>
            )}
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
