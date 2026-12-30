"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { AlertCircle, ArrowRight, Loader2, Package } from "lucide-react";
import { formatInr, type AccountOrder, type AccountOrdersResponse } from "@klarone/shared";
import { ApiClientError, apiRequest } from "@/lib/api-client";
import {
  orderStatusLabel,
  orderStatusTone,
} from "@/components/order-summary-card";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";

function formatOrderDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(date);
}

export function AccountOrdersClient() {
  const [orders, setOrders] = useState<AccountOrder[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    apiRequest<AccountOrdersResponse>("/api/account/orders", { method: "GET" })
      .then((data) => {
        if (active) setOrders(data.orders);
      })
      .catch((err) => {
        if (!active) return;
        setError(
          err instanceof ApiClientError
            ? err.message
            : "We couldn't load your orders. Please try again."
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  return (
    <div className="space-y-5">
      <div>
        <h1 className="font-heading text-2xl font-bold text-forest-950">Your orders</h1>
        <p className="mt-1 text-sm text-forest-600">
          Track deliveries, download GST invoices and raise return requests.
        </p>
      </div>

      {loading ? (
        <div className="flex justify-center py-16">
          <Loader2 className="h-6 w-6 animate-spin text-forest-700" />
        </div>
      ) : error ? (
        <p
          role="alert"
          className="flex items-start gap-1.5 rounded-xl border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm text-destructive"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" /> {error}
        </p>
      ) : orders.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center gap-3 p-8 text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-full bg-sage-100 text-forest-700">
              <Package className="h-5 w-5" />
            </div>
            <p className="text-sm text-forest-600">
              You haven&apos;t placed any orders yet.
            </p>
            <Button asChild>
              <Link href="/laptops">
                Browse laptops <ArrowRight className="h-4 w-4" />
              </Link>
            </Button>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-4">
          {orders.map((order) => {
            const tone = orderStatusTone(order);
            const itemCount = order.items.reduce((total, item) => total + item.quantity, 0);
            const firstTitle = order.items[0]?.title ?? "Laptop order";
            const badgeClass =
              tone === "danger"
                ? "bg-destructive/10 text-destructive"
                : tone === "warning"
                  ? "bg-amber-100 text-amber-900"
                  : "bg-sage-100 text-forest-800";
            return (
              <Card key={order.order_id}>
                <CardContent className="flex flex-wrap items-center justify-between gap-4 p-5">
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="font-heading text-lg font-semibold text-forest-950">
                        Order #{order.display_id ?? order.order_id}
                      </p>
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium ${badgeClass}`}
                      >
                        {orderStatusLabel(order)}
                      </span>
                    </div>
                    <p className="truncate text-sm text-forest-700">
                      {firstTitle}
                      {order.items.length > 1
                        ? ` + ${order.items.length - 1} more item${order.items.length - 1 === 1 ? "" : "s"}`
                        : ""}
                    </p>
                    <p className="text-xs text-forest-500">
                      {formatOrderDate(order.created_at)} · {itemCount} item
                      {itemCount === 1 ? "" : "s"} · {formatInr(order.grand_total_paise)}
                    </p>
                  </div>
                  <Button asChild variant="outline">
                    <Link href={`/account/orders/${encodeURIComponent(order.order_id)}`}>
                      View order
                    </Link>
                  </Button>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
