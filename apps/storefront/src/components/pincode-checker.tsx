"use client";

import { useState, type FormEvent } from "react";
import { AlertCircle, CheckCircle2, Loader2, MapPin } from "lucide-react";
import {
  COD_REASON_MESSAGES,
  formatInr,
  isValidPincode,
  type ServiceabilityResponse,
} from "@klarone/shared";
import { ApiClientError, apiRequest } from "@/lib/api-client";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

interface PincodeCheckerProps {
  orderValuePaise: number;
}

export function PincodeChecker({ orderValuePaise }: PincodeCheckerProps) {
  const [pincode, setPincode] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ServiceabilityResponse | null>(null);

  async function check(pin: string) {
    if (!isValidPincode(pin)) {
      setError("Enter a valid 6-digit Indian pincode.");
      setResult(null);
      return;
    }
    setLoading(true);
    setError(null);
    setResult(null);
    try {
      const data = await apiRequest<ServiceabilityResponse>(
        "/api/checkout/serviceability",
        {
          method: "POST",
          body: JSON.stringify({
            pincode: pin,
            order_value_paise: orderValuePaise,
          }),
        }
      );
      setResult(data);
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : "Couldn't check delivery for this pincode. Please try again."
      );
    } finally {
      setLoading(false);
    }
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void check(pincode);
  }

  const etaText = (() => {
    if (!result || !result.serviceable) return null;
    if (result.eta_min_days !== null && result.eta_max_days !== null) {
      return result.eta_min_days === result.eta_max_days
        ? `${result.eta_min_days} day${result.eta_min_days === 1 ? "" : "s"}`
        : `${result.eta_min_days}–${result.eta_max_days} days`;
    }
    return null;
  })();

  return (
    <section className="mt-12">
      <h2 className="text-2xl font-heading font-bold text-forest-950 mb-2">
        Check delivery to your pincode
      </h2>
      <p className="mb-4 text-sm text-forest-600">
        Enter your pincode to see the delivery estimate and whether Cash on
        Delivery is available.
      </p>
      <form onSubmit={handleSubmit} className="flex flex-col sm:flex-row gap-3 max-w-md">
        <label htmlFor="pdp-pincode" className="sr-only">
          Delivery pincode
        </label>
        <input
          id="pdp-pincode"
          type="text"
          inputMode="numeric"
          autoComplete="postal-code"
          value={pincode}
          onChange={(e) => {
            const next = e.target.value.replace(/\D/g, "").slice(0, 6);
            setPincode(next);
            setError(null);
            if (result && result.pincode !== next) setResult(null);
          }}
          placeholder="Enter 6-digit pincode"
          pattern="[0-9]{6}"
          maxLength={6}
          aria-invalid={Boolean(error)}
          className={cn(
            "flex-1 h-10 rounded-full border border-input bg-background px-4 py-2 text-sm focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/50",
            error && "border-destructive"
          )}
        />
        <Button type="submit" variant="outline" disabled={loading}>
          {loading ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              Checking
            </>
          ) : (
            "Check availability"
          )}
        </Button>
      </form>

      {error && (
        <p className="mt-3 flex items-center gap-1.5 text-sm text-destructive">
          <AlertCircle className="h-4 w-4" />
          {error}
        </p>
      )}

      {result && (
        <div
          className={cn(
            "mt-4 max-w-md rounded-xl border p-4 text-sm",
            result.serviceable
              ? "border-sage-200 bg-white"
              : "border-destructive/30 bg-destructive/5"
          )}
        >
          {result.serviceable ? (
            <div className="space-y-2">
              <p className="flex items-center gap-2 font-medium text-forest-950">
                <CheckCircle2 className="h-4 w-4 text-forest-700" />
                Deliverable to {result.city ?? result.pincode}
                {result.state ? `, ${result.state}` : ""}
              </p>
              {etaText && (
                <p className="text-forest-700">
                  Estimated delivery: <span className="font-medium">{etaText}</span>.
                  Free standard delivery.
                </p>
              )}
              <p className="flex items-start gap-1.5 text-xs text-forest-600">
                <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                {result.cod.available
                  ? `Cash on Delivery available — fee ${formatInr(result.cod.fee_paise)}.`
                  : result.cod.reason
                    ? COD_REASON_MESSAGES[result.cod.reason]
                    : "Cash on Delivery is not available for this order."}
              </p>
            </div>
          ) : (
            <div className="space-y-1">
              <p className="flex items-center gap-2 font-medium text-destructive">
                <AlertCircle className="h-4 w-4" />
                We don&apos;t deliver to {result.pincode} yet
              </p>
              <p className="text-xs text-forest-600">
                Try another pincode, or check back soon — we&apos;re expanding
                across India.
              </p>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
