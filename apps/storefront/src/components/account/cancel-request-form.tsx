"use client";

import { useState, type FormEvent } from "react";
import { AlertCircle, CheckCircle2, Loader2, XCircle } from "lucide-react";
import {
  CANCEL_REQUEST_REASONS,
  type RequestCreatedResponse,
} from "@klarone/shared";
import { ApiClientError, apiRequest } from "@/lib/api-client";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/input";

interface CancelRequestFormProps {
  orderId: string;
  source: "guest" | "account";
  lookupToken?: string | null;
  onSuccess?: () => void;
}

/**
 * Cancellation request (`API_SPEC.md` §5.3): free-form reason list + optional
 * notes. Works for guests (lookup token Bearer) and signed-in customers.
 */
export function CancelRequestForm({
  orderId,
  source,
  lookupToken,
  onSuccess,
}: CancelRequestFormProps) {
  const [reason, setReason] = useState("");
  const [notes, setNotes] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [created, setCreated] = useState<RequestCreatedResponse | null>(null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!reason) {
      setError("Please choose a reason for cancelling.");
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const headers: Record<string, string> = {};
      if (source === "guest" && lookupToken) {
        headers.Authorization = `Bearer ${lookupToken}`;
      }
      const data = await apiRequest<RequestCreatedResponse>(
        `/api/orders/${encodeURIComponent(orderId)}/cancel-request`,
        {
          method: "POST",
          headers,
          body: JSON.stringify({ reason, notes: notes.trim() || undefined }),
        }
      );
      setCreated(data);
      onSuccess?.();
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : "We couldn't submit your cancellation request. Please try again."
      );
    } finally {
      setSubmitting(false);
    }
  }

  if (created) {
    return (
      <div className="rounded-xl border border-sage-200 bg-sage-50 p-4 text-sm text-forest-800">
        <p className="flex items-center gap-2 font-medium">
          <CheckCircle2 className="h-4 w-4" /> Cancellation request received
        </p>
        <p className="mt-1 text-xs">
          Request ID: <span className="font-mono">{created.request_id}</span>. Our team
          will review it and email you an update. You can keep tracking this request
          under your order.
        </p>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-3">
      <div>
        <Label htmlFor={`cancel_reason_${orderId}`}>Reason for cancellation</Label>
        <select
          id={`cancel_reason_${orderId}`}
          value={reason}
          onChange={(event) => {
            setReason(event.target.value);
            setError(null);
          }}
          className="mt-1.5 flex h-10 w-full rounded-full border border-input bg-background px-4 text-sm focus-visible:border-ring focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
          aria-invalid={Boolean(error)}
        >
          <option value="">Select a reason…</option>
          {CANCEL_REQUEST_REASONS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      </div>
      <div>
        <Label htmlFor={`cancel_notes_${orderId}`}>Anything else we should know? (optional)</Label>
        <Textarea
          id={`cancel_notes_${orderId}`}
          value={notes}
          onChange={(event) => setNotes(event.target.value)}
          maxLength={1000}
          placeholder="Tell us a little more…"
          className="mt-1.5"
        />
      </div>
      {error && (
        <p
          role="alert"
          className="flex items-start gap-1.5 rounded-xl border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          {error}
        </p>
      )}
      <Button type="submit" variant="outline" disabled={submitting}>
        {submitting ? (
          <Loader2 className="h-4 w-4 animate-spin" />
        ) : (
          <XCircle className="h-4 w-4" />
        )}
        Submit cancellation request
      </Button>
      <p className="text-xs text-forest-500">
        Cancellation is only possible before your order is dispatched. Once shipped,
        you can raise a return request after delivery.
      </p>
    </form>
  );
}
