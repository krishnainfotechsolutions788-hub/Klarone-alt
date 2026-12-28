"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Loader2,
  RefreshCw,
  RotateCcw,
} from "lucide-react";
import {
  formatInr,
  type CheckoutSessionStatusResponse,
} from "@klarone/shared";
import { ApiClientError, apiRequest } from "@/lib/api-client";
import {
  getSessionEmail,
  rememberOrderEmail,
} from "@/lib/order-session";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";

const POLL_INTERVAL_MS = 3000;
const MAX_AUTO_POLLS = 100;

function failureCopy(reason: string | null): string {
  switch (reason) {
    case "out_of_stock":
      return "An item in your cart went out of stock before your payment completed. Any amount captured has been refunded in full to your original payment method, and we've emailed you the details.";
    case "price_changed":
      return "The price of an item in your cart changed before your payment completed, so we didn't place the order at the new price. Any amount captured has been refunded in full and we've emailed you the details.";
    case "cart_empty":
      return "Your cart was emptied before your payment completed, so we couldn't place the order. Any amount captured has been refunded in full.";
    case "amount_mismatch":
      return "The amount we received didn't match your order total, so we've refunded the payment in full.";
    default:
      return "We couldn't confirm this payment. If any amount was debited, it will be refunded to your original payment method. You can start a fresh checkout.";
  }
}

export function OrderPendingClient() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const sessionId = searchParams.get("session_id")?.trim() ?? "";

  const [session, setSession] = useState<CheckoutSessionStatusResponse | null>(null);
  const [loading, setLoading] = useState(Boolean(sessionId));
  const [checking, setChecking] = useState(false);
  const [notFound, setNotFound] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [autoPolling, setAutoPolling] = useState(true);
  const pollsRef = useRef(0);
  const redirectingRef = useRef(false);
  const mountedRef = useRef(true);

  const handleSuccess = useCallback(
    (data: CheckoutSessionStatusResponse) => {
      if (redirectingRef.current || !data.order_id) return;
      redirectingRef.current = true;
      const storedEmail = getSessionEmail(sessionId);
      if (storedEmail) {
        rememberOrderEmail(data.order_id, storedEmail, data.payment_method);
      }
      router.replace(
        `/orders/confirmation?order_id=${encodeURIComponent(data.order_id)}`
      );
    },
    [router, sessionId]
  );

  const poll = useCallback(async () => {
    if (!sessionId) return;
    setChecking(true);
    try {
      const data = await apiRequest<CheckoutSessionStatusResponse>(
        `/api/checkout/sessions/${encodeURIComponent(sessionId)}`
      );
      if (!mountedRef.current) return;
      setSession(data);
      setError(null);
      setNotFound(false);
      if (data.status === "confirmed" && data.order_id) {
        handleSuccess(data);
      }
    } catch (err) {
      if (!mountedRef.current) return;
      if (err instanceof ApiClientError && err.status === 404) {
        setNotFound(true);
        setAutoPolling(false);
        setError(null);
      } else {
        setError(
          err instanceof ApiClientError
            ? err.message
            : "We couldn't check your payment status. We'll keep trying."
        );
      }
    } finally {
      if (mountedRef.current) {
        setChecking(false);
        setLoading(false);
      }
    }
  }, [handleSuccess, sessionId]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    if (!sessionId) return;
    const timer = window.setTimeout(() => void poll(), 0);
    return () => window.clearTimeout(timer);
  }, [poll, sessionId]);

  const status = session?.status;
  const isPending = status === "pending_payment" || status === "processing";

  useEffect(() => {
    if (!sessionId || !isPending || !autoPolling) return;
    const timer = window.setInterval(() => {
      if (document.hidden) return;
      pollsRef.current += 1;
      if (pollsRef.current > MAX_AUTO_POLLS) {
        setAutoPolling(false);
        window.clearInterval(timer);
        return;
      }
      void poll();
    }, POLL_INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, [autoPolling, isPending, poll, sessionId]);

  useEffect(() => {
    if (!isPending) return;
    const timer = window.setTimeout(() => setAutoPolling(false), POLL_INTERVAL_MS * MAX_AUTO_POLLS * 2);
    return () => window.clearTimeout(timer);
  }, [isPending]);

  if (!sessionId) {
    return (
      <Card>
        <CardContent className="p-8 text-center">
          <AlertCircle className="mx-auto h-8 w-8 text-destructive" />
          <h1 className="mt-3 font-heading text-xl font-semibold text-forest-950">
            Payment status link is incomplete
          </h1>
          <p className="mt-2 text-sm text-forest-600">
            Open the link from your checkout tab, or find your order with your
            order number and email.
          </p>
          <div className="mt-5 flex flex-wrap justify-center gap-3">
            <Button asChild>
              <Link href="/orders/lookup">Find your order</Link>
            </Button>
            <Button asChild variant="outline">
              <Link href="/checkout">Go to checkout</Link>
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
        <p className="mt-4 text-sm text-forest-600">Checking your payment status…</p>
      </div>
    );
  }

  if (notFound) {
    return (
      <Card>
        <CardContent className="p-8 text-center">
          <AlertCircle className="mx-auto h-8 w-8 text-destructive" />
          <h1 className="mt-3 font-heading text-xl font-semibold text-forest-950">
            We couldn&apos;t find that checkout session
          </h1>
          <p className="mt-2 text-sm text-forest-600">
            It may have expired or the link may be incorrect. If you completed a
            payment, look up your order using your order ID and email.
          </p>
          <div className="mt-5 flex flex-wrap justify-center gap-3">
            <Button asChild>
              <Link href="/orders/lookup">Find your order</Link>
            </Button>
            <Button asChild variant="outline">
              <Link href="/cart">Back to cart</Link>
            </Button>
          </div>
        </CardContent>
      </Card>
    );
  }

  if (session && status === "confirmed" && session.order_id) {
    return (
      <Card>
        <CardContent className="flex flex-col items-center p-8 text-center">
          <CheckCircle2 className="h-10 w-10 text-forest-700" />
          <h1 className="mt-3 font-heading text-xl font-semibold text-forest-950">
            Payment confirmed
          </h1>
          <p className="mt-2 text-sm text-forest-600">
            Taking you to your order details…
          </p>
          <Loader2 className="mt-4 h-5 w-5 animate-spin text-forest-700" />
          <Button asChild className="mt-5">
            <Link
              href={`/orders/confirmation?order_id=${encodeURIComponent(session.order_id)}`}
            >
              View order
            </Link>
          </Button>
        </CardContent>
      </Card>
    );
  }

  if (session && status === "refunded") {
    return (
      <Card>
        <CardContent className="p-8 text-center">
          <RotateCcw className="mx-auto h-9 w-9 text-amber-600" />
          <h1 className="mt-3 font-heading text-xl font-semibold text-forest-950">
            Order not completed — payment refunded
          </h1>
          <p className="mt-2 text-sm text-forest-600">
            {failureCopy(session.failure_reason)}
          </p>
          <p className="mt-3 text-xs text-forest-600">
            Refund amount:{" "}
            <span className="font-semibold text-forest-950">
              {formatInr(session.totals.grand_total_paise)}
            </span>{" "}
            · Session {session.checkout_session_id}
          </p>
          <div className="mt-5 flex flex-wrap justify-center gap-3">
            <Button asChild>
              <Link href="/cart">Review your cart</Link>
            </Button>
            <Button asChild variant="outline">
              <Link href="/orders/lookup">Find another order</Link>
            </Button>
          </div>
        </CardContent>
      </Card>
    );
  }

  if (session && status === "refund_pending") {
    return (
      <Card>
        <CardContent className="p-8 text-center">
          <RotateCcw className="mx-auto h-9 w-9 text-amber-600" />
          <h1 className="mt-3 font-heading text-xl font-semibold text-forest-950">
            We&apos;re processing your refund
          </h1>
          <p className="mt-2 text-sm text-forest-600">
            Your payment couldn&apos;t be matched to an available unit, so a full
            refund of{" "}
            <span className="font-semibold text-forest-950">
              {formatInr(session.totals.grand_total_paise)}
            </span>{" "}
            is being processed to your original payment method. We&apos;ve emailed
            you the details.
          </p>
          <div className="mt-5 flex flex-wrap justify-center gap-3">
            <Button asChild>
              <Link href="/cart">Review your cart</Link>
            </Button>
            <Button asChild variant="outline">
              <Link href="/laptops">Browse laptops</Link>
            </Button>
          </div>
        </CardContent>
      </Card>
    );
  }

  if (
    session &&
    (status === "payment_failed" ||
      status === "failed" ||
      status === "expired" ||
      status === "cancelled")
  ) {
    const expired = status === "expired";
    const cancelled = status === "cancelled";
    return (
      <Card>
        <CardContent className="p-8 text-center">
          <AlertCircle className="mx-auto h-9 w-9 text-destructive" />
          <h1 className="mt-3 font-heading text-xl font-semibold text-forest-950">
            {expired
              ? "Payment session expired"
              : cancelled
                ? "Checkout was cancelled"
                : "Payment didn't go through"}
          </h1>
          <p className="mt-2 text-sm text-forest-600">
            {expired
              ? "This payment session timed out before it was completed. No money was captured for this session. Start a new checkout whenever you're ready."
              : cancelled
                ? "This checkout session was closed before payment completed. You can start a new checkout."
                : "No money was captured. Your cart is still saved — you can try again with UPI, card or netbanking, or switch to Cash on Delivery."}
          </p>
          <div className="mt-5 flex flex-wrap justify-center gap-3">
            <Button asChild>
              <Link href="/checkout">Try payment again</Link>
            </Button>
            <Button asChild variant="outline">
              <Link href="/cart">Review your cart</Link>
            </Button>
          </div>
          <p className="mt-3 text-xs text-forest-500">
            Prefer paying at delivery? Choose Cash on Delivery at checkout where
            available.
          </p>
        </CardContent>
      </Card>
    );
  }

  // Pending payment / processing (or initial unknown state)
  return (
    <Card>
      <CardContent className="p-8 text-center">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-sage-100 text-forest-700">
          {checking ? (
            <Loader2 className="h-7 w-7 animate-spin" />
          ) : (
            <Clock className="h-7 w-7" />
          )}
        </div>
        <h1 className="mt-4 font-heading text-2xl font-bold text-forest-950">
          We&apos;re confirming your payment
        </h1>
        <p className="mt-2 text-sm text-forest-600">
          Keep this page open — it updates automatically. If you completed the
          payment, your order will appear here shortly even if you closed the
          payment window. You don&apos;t need to pay again.
        </p>

        {session && (
          <div className="mx-auto mt-5 max-w-sm rounded-xl border border-sage-200 bg-white px-4 py-3 text-left text-xs text-forest-700">
            <div className="flex justify-between py-0.5">
              <span>Amount</span>
              <span className="font-semibold text-forest-950">
                {formatInr(session.totals.grand_total_paise)}
              </span>
            </div>
            <div className="flex justify-between py-0.5">
              <span>Status</span>
              <span className="font-medium text-forest-950">
                {session.status === "processing"
                  ? "Finalising your order"
                  : "Waiting for payment confirmation"}
              </span>
            </div>
            <div className="flex justify-between py-0.5">
              <span>Session</span>
              <span className="font-mono text-[11px]">{session.checkout_session_id}</span>
            </div>
          </div>
        )}

        {error && (
          <p className="mx-auto mt-4 flex max-w-sm items-start justify-center gap-1.5 text-xs text-amber-700">
            <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            {error}
          </p>
        )}

        {!autoPolling && (
          <div className="mt-5 space-y-2">
            <p className="text-xs text-forest-600">
              Taking longer than usual? Check status again, or find your order
              with your order ID and email.
            </p>
            <div className="flex flex-wrap justify-center gap-3">
              <Button type="button" onClick={() => void poll()} disabled={checking}>
                <RefreshCw className="h-4 w-4" /> Check status
              </Button>
              <Button asChild variant="outline">
                <Link href="/orders/lookup">Find your order</Link>
              </Button>
            </div>
          </div>
        )}

        {autoPolling && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="mt-5"
            onClick={() => void poll()}
            disabled={checking}
          >
            <RefreshCw className="h-3.5 w-3.5" /> Check now
          </Button>
        )}
      </CardContent>
    </Card>
  );
}
