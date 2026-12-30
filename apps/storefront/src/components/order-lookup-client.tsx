"use client";

import { useState, type FormEvent } from "react";
import { AlertCircle, Loader2, PackageSearch } from "lucide-react";
import { isValidEmail, type OrderLookupResponse, type OrderSummary } from "@klarone/shared";
import { ApiClientError, apiRequest } from "@/lib/api-client";
import { rememberLookupToken, rememberOrderEmail } from "@/lib/order-session";
import { GuestOrderActions } from "@/components/order-guest-actions";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

const GENERIC_NOT_FOUND =
  "We couldn't find an order matching those details. Check your order number and email and try again.";

export function OrderLookupClient() {
  const [orderId, setOrderId] = useState("");
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [order, setOrder] = useState<OrderSummary | null>(null);
  const [lookupToken, setLookupToken] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const id = orderId.trim();
    const normalizedEmail = email.trim().toLowerCase();
    setError(null);
    setNotFound(false);
    if (!id) {
      setError("Enter the order number from your confirmation email.");
      return;
    }
    if (!isValidEmail(normalizedEmail)) {
      setError("Enter the email address you used at checkout.");
      return;
    }

    setLoading(true);
    try {
      const data = await apiRequest<OrderLookupResponse>("/api/orders/lookup", {
        method: "POST",
        body: JSON.stringify({ order_id: id, email: normalizedEmail }),
      });
      setOrder(data);
      setLookupToken(data.lookup_token ?? null);
      if (data.lookup_token) {
        rememberLookupToken(data.order_id, data.lookup_token);
      }
      rememberOrderEmail(data.order_id, normalizedEmail, data.payment_method);
    } catch (err) {
      if (err instanceof ApiClientError && err.status === 404) {
        setNotFound(true);
      } else {
        setError(
          err instanceof ApiClientError
            ? err.message
            : "We couldn't look up your order right now. Please try again."
        );
      }
    } finally {
      setLoading(false);
    }
  }

  if (order) {
    return (
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="font-heading text-2xl font-bold text-forest-950">Your order</h1>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => {
              setOrder(null);
              setLookupToken(null);
              setError(null);
              setNotFound(false);
            }}
          >
            Look up another order
          </Button>
        </div>
        <GuestOrderActions order={order} lookupToken={lookupToken} />
        <div className="rounded-xl border border-sage-200 bg-white px-4 py-3 text-xs text-forest-600">
          Can&apos;t see an update? Email us at{" "}
          <a
            href="mailto:support@klarone.in"
            className="font-medium text-forest-950 underline"
          >
            support@klarone.in
          </a>{" "}
          with your order number and we&apos;ll help.
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-lg">
      <Card>
        <CardHeader>
          <div className="mb-2 flex h-12 w-12 items-center justify-center rounded-full bg-sage-100 text-forest-700">
            <PackageSearch className="h-5 w-5" />
          </div>
          <CardTitle className="font-heading text-2xl text-forest-950">
            Find your order
          </CardTitle>
          <CardDescription>
            Enter your order number (or order ID) and the email you used at
            checkout. You don&apos;t need an account.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit} noValidate className="space-y-4">
            <div>
              <Label htmlFor="lookup_order_id">Order number or order ID</Label>
              <Input
                id="lookup_order_id"
                name="order_id"
                value={orderId}
                onChange={(e) => {
                  setOrderId(e.target.value);
                  setError(null);
                  setNotFound(false);
                }}
                placeholder="e.g. 1042 or order_01…"
                autoComplete="off"
                className="mt-1.5"
                aria-invalid={Boolean(error || notFound)}
              />
              <p className="mt-1 text-xs text-forest-500">
                Find it in your order confirmation email.
              </p>
            </div>
            <div>
              <Label htmlFor="lookup_email">Email used at checkout</Label>
              <Input
                id="lookup_email"
                name="email"
                type="email"
                autoComplete="email"
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  setError(null);
                  setNotFound(false);
                }}
                placeholder="you@example.com"
                className="mt-1.5"
                aria-invalid={Boolean(error || notFound)}
              />
            </div>

            {(error || notFound) && (
              <p
                role="alert"
                className="flex items-start gap-1.5 rounded-xl border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                {error ?? GENERIC_NOT_FOUND}
              </p>
            )}

            <Button type="submit" size="lg" className="w-full" disabled={loading}>
              {loading && <Loader2 className="h-4 w-4 animate-spin" />}
              View order
            </Button>
          </form>

          <p className="mt-4 text-center text-xs text-forest-500">
            For your privacy, order details are only shown when the email matches
            the one used at checkout.
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
