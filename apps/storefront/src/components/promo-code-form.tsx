"use client";

import { useState, type FormEvent } from "react";
import { Tag, X } from "lucide-react";
import { useCart } from "@/components/cart-provider";
import { ApiClientError } from "@/lib/api-client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

/**
 * Coupon code input backed by Medusa core promotions. The applied codes and
 * discount amount always come from the server cart totals.
 */
export function PromoCodeForm({ className = "" }: { className?: string }) {
  const { cart, busy, applyPromoCode, removePromoCode } = useCart();
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState<string | null>(null);
  const appliedCodes = cart?.promo_codes ?? [];

  async function handleApply(event: FormEvent) {
    event.preventDefault();
    const trimmed = code.trim();
    if (!trimmed) {
      setError("Enter a coupon code.");
      return;
    }
    if (trimmed.length > 40) {
      setError("That coupon code is too long.");
      return;
    }
    setError(null);
    setPending("apply");
    try {
      await applyPromoCode(trimmed);
      setCode("");
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : "We couldn't apply that coupon code. Please try again."
      );
    } finally {
      setPending(null);
    }
  }

  async function handleRemove(target: string) {
    setError(null);
    setPending(target);
    try {
      await removePromoCode(target);
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : "We couldn't remove that coupon code. Please try again."
      );
    } finally {
      setPending(null);
    }
  }

  return (
    <div className={className}>
      <form onSubmit={handleApply} className="flex gap-2">
        <label htmlFor="promo-code" className="sr-only">
          Coupon code
        </label>
        <div className="relative flex-1">
          <Tag
            className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-forest-500"
            aria-hidden="true"
          />
          <Input
            id="promo-code"
            name="promo-code"
            value={code}
            onChange={(event) => {
              setCode(event.target.value.toUpperCase());
              if (error) setError(null);
            }}
            placeholder="Coupon code"
            autoComplete="off"
            maxLength={40}
            className="pl-8 text-sm"
            aria-invalid={Boolean(error)}
            aria-describedby={error ? "promo-code-error" : undefined}
          />
        </div>
        <Button
          type="submit"
          variant="outline"
          size="sm"
          disabled={busy || pending !== null}
          className="shrink-0"
        >
          {pending === "apply" ? "Applying…" : "Apply"}
        </Button>
      </form>

      {error && (
        <p id="promo-code-error" role="alert" className="mt-2 text-xs text-destructive">
          {error}
        </p>
      )}

      {appliedCodes.length > 0 && (
        <ul className="mt-2 flex flex-wrap gap-1.5">
          {appliedCodes.map((appliedCode) => (
            <li
              key={appliedCode}
              className="inline-flex items-center gap-1 rounded-full border border-sage-200 bg-sage-50 py-0.5 pl-2.5 pr-1 text-xs font-medium text-forest-800"
            >
              {appliedCode}
              <button
                type="button"
                onClick={() => void handleRemove(appliedCode)}
                disabled={busy || pending !== null}
                className="rounded-full p-0.5 text-forest-600 transition-colors hover:bg-sage-200 hover:text-forest-950 disabled:opacity-50"
                aria-label={`Remove coupon ${appliedCode}`}
              >
                <X className="h-3 w-3" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
