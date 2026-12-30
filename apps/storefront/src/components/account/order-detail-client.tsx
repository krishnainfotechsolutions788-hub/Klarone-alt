"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  ClipboardList,
  Loader2,
  RotateCcw,
} from "lucide-react";
import {
  CANCEL_REQUEST_REASONS,
  RETURN_REQUEST_REASONS,
  type AccountOrder,
  type ReturnRequestSummary,
} from "@klarone/shared";
import { ApiClientError, apiRequest } from "@/lib/api-client";
import { OrderSummaryCard } from "@/components/order-summary-card";
import { InvoiceDownloadLink } from "@/components/account/invoice-download-link";
import { CancelRequestForm } from "@/components/account/cancel-request-form";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

const STATUS_LABELS: Record<string, string> = {
  requested: "Requested",
  approved: "Approved",
  rejected: "Rejected",
  received: "Item received",
  refunded: "Refunded",
  closed: "Closed",
};

function reasonLabel(request: ReturnRequestSummary): string {
  const list =
    request.request_type === "cancel" ? CANCEL_REQUEST_REASONS : RETURN_REQUEST_REASONS;
  return list.find((reason) => reason.value === request.reason_code)?.label ??
    request.reason_code;
}

function formatDateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(date);
}

export function AccountOrderDetailClient({ orderId }: { orderId: string }) {
  const [order, setOrder] = useState<AccountOrder | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadOrder = useCallback(async () => {
    try {
      const data = await apiRequest<AccountOrder>(
        `/api/account/orders/${encodeURIComponent(orderId)}`,
        { method: "GET" }
      );
      setOrder(data);
      setError(null);
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : "We couldn't load that order. Please try again."
      );
    } finally {
      setLoading(false);
    }
  }, [orderId]);

  useEffect(() => {
    let active = true;
    apiRequest<AccountOrder>(`/api/account/orders/${encodeURIComponent(orderId)}`, {
      method: "GET",
    })
      .then((data) => {
        if (active) setOrder(data);
      })
      .catch((err) => {
        if (!active) return;
        setError(
          err instanceof ApiClientError
            ? err.message
            : "We couldn't load that order. Please try again."
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [orderId]);

  return (
    <div className="space-y-5">
      <Link
        href="/account/orders"
        className="inline-flex items-center gap-1.5 text-sm font-medium text-forest-700 hover:text-forest-950"
      >
        <ArrowLeft className="h-4 w-4" /> All orders
      </Link>

      {loading ? (
        <div className="flex justify-center py-16">
          <Loader2 className="h-6 w-6 animate-spin text-forest-700" />
        </div>
      ) : error || !order ? (
        <Card>
          <CardContent className="space-y-4 p-6 text-center">
            <AlertCircle className="mx-auto h-8 w-8 text-destructive" />
            <p className="text-sm text-forest-700">{error ?? "Order not found."}</p>
            <Button asChild variant="outline">
              <Link href="/account/orders">Back to orders</Link>
            </Button>
          </CardContent>
        </Card>
      ) : (
        <>
          <OrderSummaryCard
            order={order}
            invoiceAction={
              <InvoiceDownloadLink
                source="account"
                orderId={order.order_id}
                available={order.invoice.available}
                invoiceNumber={order.invoice.invoice_number}
              />
            }
          />

          {order.return_requests.length > 0 && (
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="flex items-center gap-2 font-heading text-lg text-forest-950">
                  <ClipboardList className="h-5 w-5" /> Requests
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                {order.return_requests.map((request) => (
                  <div
                    key={request.id}
                    className="rounded-xl border border-sage-200 bg-sage-50/60 px-4 py-3 text-sm"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="font-medium text-forest-950">
                        {request.request_type === "cancel"
                          ? "Cancellation request"
                          : "Return request"}{" "}
                        · {reasonLabel(request)}
                      </p>
                      <span className="rounded-full bg-white px-2.5 py-0.5 text-[11px] font-medium text-forest-800">
                        {STATUS_LABELS[request.status] ?? request.status}
                      </span>
                    </div>
                    {request.notes && (
                      <p className="mt-1.5 text-xs leading-relaxed text-forest-700">
                        {request.notes}
                      </p>
                    )}
                    <p className="mt-1.5 text-[11px] text-forest-500">
                      Submitted {formatDateTime(request.created_at)}
                      {request.photo_object_keys.length > 0
                        ? ` · ${request.photo_object_keys.length} photo${request.photo_object_keys.length === 1 ? "" : "s"} attached`
                        : ""}
                    </p>
                  </div>
                ))}
              </CardContent>
            </Card>
          )}

          {order.can_return && (
            <Card>
              <CardContent className="flex flex-wrap items-center justify-between gap-4 p-5">
                <div className="flex items-start gap-3">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-sage-100 text-forest-700">
                    <RotateCcw className="h-5 w-5" />
                  </div>
                  <div>
                    <p className="font-heading text-lg font-semibold text-forest-950">
                      Something wrong with this order?
                    </p>
                    <p className="mt-0.5 text-sm text-forest-600">
                      Raise a return request with a reason and optional photos. Our team
                      reviews every request and emails you the next steps.
                    </p>
                  </div>
                </div>
                <Button asChild>
                  <Link href={`/account/orders/${encodeURIComponent(order.order_id)}/return`}>
                    Request a return
                  </Link>
                </Button>
              </CardContent>
            </Card>
          )}

          {order.can_cancel && (
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="font-heading text-lg text-forest-950">
                  Cancel this order
                </CardTitle>
                <p className="text-sm text-forest-600">
                  Cancellation is only possible before dispatch. Once shipped, you can
                  raise a return request after delivery.
                </p>
              </CardHeader>
              <CardContent>
                <CancelRequestForm
                  orderId={order.order_id}
                  source="account"
                  onSuccess={() => {
                    void loadOrder();
                  }}
                />
              </CardContent>
            </Card>
          )}

          {!order.can_cancel && !order.can_return && order.return_requests.length === 0 && (
            <p className="flex items-start gap-2 rounded-xl border border-sage-200 bg-white px-4 py-3 text-xs text-forest-600">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
              Need help with this order? Email{" "}
              <a href="mailto:support@klarone.in" className="font-medium underline">
                support@klarone.in
              </a>{" "}
              with your order number.
            </p>
          )}
        </>
      )}
    </div>
  );
}
