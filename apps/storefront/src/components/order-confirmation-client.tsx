"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { AlertCircle, ArrowRight, Loader2, Mail } from "lucide-react";
import { isValidEmail, type OrderLookupResponse, type OrderSummary } from "@klarone/shared";
import { ApiClientError, apiRequest } from "@/lib/api-client";
import {
  getOrderEmail,
  rememberLookupToken,
  rememberOrderEmail,
} from "@/lib/order-session";
import { trackPurchaseOnce } from "@/lib/analytics-client";
import { GuestOrderActions } from "@/components/order-guest-actions";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export function OrderConfirmationClient() {
  const searchParams = useSearchParams();
  const orderId = searchParams.get("order_id")?.trim() ?? "";

  const [order, setOrder] = useState<OrderSummary | null>(null);
  const [lookupToken, setLookupToken] = useState<string | null>(null);
  const [loading, setLoading] = useState(Boolean(orderId));
  const [submitting, setSubmitting] = useState(false);
  const [notFound, setNotFound] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [email, setEmail] = useState("");
  const [emailInput, setEmailInput] = useState("");
  const initialFetchStarted = useRef(false);

  const loadOrder = useCallback(
    async (lookupEmail: string) => {
      if (!orderId) return;
      setLoading(true);
      setError(null);
      setNotFound(false);
      try {
        const data = await apiRequest<OrderLookupResponse>("/api/orders/lookup", {
          method: "POST",
          body: JSON.stringify({ order_id: orderId, email: lookupEmail }),
        });
        setOrder(data);
        setLookupToken(data.lookup_token ?? null);
        if (data.lookup_token) {
          rememberLookupToken(data.order_id, data.lookup_token);
        }
        setEmail(lookupEmail);
        rememberOrderEmail(orderId, lookupEmail, data.payment_method);
      } catch (err) {
        if (err instanceof ApiClientError && err.status === 404) {
          setNotFound(true);
        } else {
          setError(
            err instanceof ApiClientError
              ? err.message
              : "We couldn't load your order right now. Please try again."
          );
        }
      } finally {
        setLoading(false);
      }
    },
    [orderId]
  );

  useEffect(() => {
    if (!orderId || initialFetchStarted.current) return;
    initialFetchStarted.current = true;
    const stored = getOrderEmail(orderId);
    // Defer to a task so the initial client render matches SSR markup and the
    // state updates happen outside the effect body.
    const timer = window.setTimeout(() => {
      if (stored) {
        void loadOrder(stored);
      } else {
        setLoading(false);
      }
    }, 0);
    return () => window.clearTimeout(timer);
  }, [orderId, loadOrder]);

  useEffect(() => {
    if (!order) return;
    trackPurchaseOnce(order.order_id, {
      value: order.grand_total_paise / 100,
      currency: "INR",
      payment_type: order.payment_method,
      items: order.items.map((item) => ({
        item_name: item.title,
        quantity: item.quantity,
        price: item.unit_price_paise / 100,
      })),
    });
  }, [order]);

  async function handleEmailSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const normalized = emailInput.trim().toLowerCase();
    if (!isValidEmail(normalized)) {
      setError("Enter the email address you used at checkout.");
      return;
    }
    setSubmitting(true);
    setError(null);
    await loadOrder(normalized);
    setSubmitting(false);
  }

  if (!orderId) {
    return (
      <Card>
        <CardContent className="p-8 text-center">
          <AlertCircle className="mx-auto h-8 w-8 text-destructive" />
          <h1 className="mt-3 font-heading text-xl font-semibold text-forest-950">
            We couldn&apos;t find that order
          </h1>
          <p className="mt-2 text-sm text-forest-600">
            The confirmation link is missing an order number. Use guest order
            lookup with your order ID and email to view it.
          </p>
          <div className="mt-5 flex flex-wrap justify-center gap-3">
            <Button asChild>
              <Link href="/orders/lookup">Find your order</Link>
            </Button>
            <Button asChild variant="outline">
              <Link href="/laptops">Browse laptops</Link>
            </Button>
          </div>
        </CardContent>
      </Card>
    );
  }

  if (loading) {
    return (
      <div className="flex flex-col items-center py-20 text-center">
        <Loader2 className="h-7 w-7 animate-spin text-forest-700" />
        <p className="mt-4 text-sm text-forest-600">Loading your order…</p>
      </div>
    );
  }

  if (order) {
    return (
      <div className="space-y-6">
        <div className="text-center">
          <h1 className="font-heading text-3xl font-bold text-forest-950">
            {order.payment_method === "cod"
              ? "Order placed"
              : order.payment_status === "refunded"
                ? "Order not completed"
                : "Payment successful"}
          </h1>
          <p className="mt-2 text-sm text-forest-600">
            Thank you for choosing Klarone. A confirmation email is on its way to{" "}
            <span className="font-medium text-forest-950">{order.email}</span>.
          </p>
        </div>

        <GuestOrderActions order={order} lookupToken={lookupToken} />

        <div className="flex flex-wrap justify-center gap-3">
          <Button asChild>
            <Link href="/laptops">
              Continue shopping <ArrowRight className="h-4 w-4" />
            </Link>
          </Button>
          <Button asChild variant="outline">
            <Link href="/orders/lookup">Look up another order</Link>
          </Button>
        </div>
        <p className="text-center text-xs text-forest-500">
          We&apos;ll send order and delivery updates by email. No SMS updates.
        </p>
      </div>
    );
  }

  return (
    <Card className="mx-auto max-w-lg">
      <CardContent className="p-6 sm:p-8">
        <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-sage-100 text-forest-700">
          <Mail className="h-5 w-5" />
        </div>
        <h1 className="font-heading text-xl font-semibold text-forest-950">
          Confirm your email to view order #{orderId}
        </h1>
        <p className="mt-2 text-sm text-forest-600">
          For your privacy, enter the email address you used at checkout. We only
          show order details when the email matches.
        </p>

        <form onSubmit={handleEmailSubmit} noValidate className="mt-5 space-y-3">
          <div>
            <Label htmlFor="order_email">Email used at checkout</Label>
            <Input
              id="order_email"
              type="email"
              autoComplete="email"
              value={emailInput}
              onChange={(e) => {
                setEmailInput(e.target.value);
                setError(null);
                setNotFound(false);
              }}
              placeholder="you@example.com"
              className="mt-1.5"
              aria-invalid={Boolean(error)}
            />
          </div>
          {(error || notFound) && (
            <p className="flex items-start gap-1.5 text-sm text-destructive">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              {error ??
                "We couldn't find an order matching those details. Check your order number and email and try again."}
            </p>
          )}
          <Button type="submit" className="w-full" size="lg" disabled={submitting}>
            {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
            View order
          </Button>
        </form>

        <div className="mt-4 text-center text-xs text-forest-600">
          <Link href="/orders/lookup" className="font-medium underline-offset-2 hover:underline">
            Look up with a different order number
          </Link>
        </div>
        {email && (
          <p className="mt-2 text-center text-[11px] text-forest-500">
            Previously tried: {email}
          </p>
        )}
      </CardContent>
    </Card>
  );
}
