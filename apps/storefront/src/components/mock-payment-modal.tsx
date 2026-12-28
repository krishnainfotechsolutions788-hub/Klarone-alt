"use client";

import { useEffect } from "react";
import { Loader2, ShieldCheck, X } from "lucide-react";
import { formatInr, type CheckoutPrepaidOrderResponse } from "@klarone/shared";
import { Button } from "@/components/ui/button";

interface MockPaymentModalProps {
  attempt: CheckoutPrepaidOrderResponse;
  busy: boolean;
  onSuccess: () => void;
  onFailure: () => void;
  onClose: () => void;
}

/**
 * Local/staging stand-in for Razorpay Checkout.js when API keys are absent.
 * It mimics the hosted checkout's success/failure callback so the browser
 * verification path and failure handling can be tested end-to-end.
 */
export function MockPaymentModal({
  attempt,
  busy,
  onSuccess,
  onFailure,
  onClose,
}: MockPaymentModalProps) {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !busy) onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [busy, onClose]);

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-forest-950/70 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="mock-payment-title"
    >
      <div className="w-full max-w-md rounded-2xl border border-border bg-cream-50 p-6 shadow-xl">
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="mb-1 inline-flex items-center gap-1.5 rounded-full bg-lime-300 px-2.5 py-0.5 text-xs font-semibold text-forest-950">
              Test mode
            </div>
            <h2
              id="mock-payment-title"
              className="font-heading text-xl font-semibold text-forest-950"
            >
              Mock Razorpay Checkout
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            className="rounded-full p-1.5 text-forest-600 hover:bg-muted hover:text-forest-950 disabled:opacity-50"
            aria-label="Close payment window"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <p className="mt-3 text-sm text-forest-700">
          Razorpay API keys are not configured in this environment. This window
          simulates the hosted checkout callback for order{" "}
          <span className="font-medium text-forest-950">
            {attempt.razorpay_order_id}
          </span>
          .
        </p>

        <div className="mt-4 rounded-xl border border-sage-200 bg-white p-4">
          <div className="flex items-center justify-between text-sm">
            <span className="text-forest-600">Amount payable</span>
            <span className="font-heading text-2xl font-bold text-forest-950">
              {formatInr(attempt.amount_paise)}
            </span>
          </div>
          <div className="mt-2 flex items-center gap-1.5 text-xs text-forest-600">
            <ShieldCheck className="h-3.5 w-3.5" />
            No real money moves in test mode. Signature verification and order
            completion still run on the server.
          </div>
        </div>

        <div className="mt-5 space-y-2">
          <Button
            type="button"
            size="lg"
            className="w-full"
            disabled={busy}
            onClick={onSuccess}
          >
            {busy && <Loader2 className="h-4 w-4 animate-spin" />}
            Simulate successful payment
          </Button>
          <Button
            type="button"
            variant="outline"
            size="lg"
            className="w-full"
            disabled={busy}
            onClick={onFailure}
          >
            Simulate failed payment
          </Button>
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            className="w-full py-2 text-center text-xs font-medium text-forest-600 underline-offset-2 hover:underline disabled:opacity-50"
          >
            Close and decide later
          </button>
        </div>
      </div>
    </div>
  );
}
