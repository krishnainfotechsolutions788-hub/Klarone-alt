"use client";

import { useState } from "react";
import { CheckCircle2, Loader2, Mail } from "lucide-react";
import { ApiClientError, apiRequest } from "@/lib/api-client";
import { Button } from "@/components/ui/button";

interface VerifyEmailBannerProps {
  email: string;
  verified: boolean;
}

/** Resend / status banner for the customer's email verification state. */
export function VerifyEmailBanner({ email, verified }: VerifyEmailBannerProps) {
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const [alreadyVerified, setAlreadyVerified] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (verified || alreadyVerified) {
    return (
      <div className="flex items-start gap-2 rounded-xl border border-sage-200 bg-sage-50 px-4 py-3 text-sm text-forest-800">
        <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
        <div>
          <p className="font-medium">Email verified</p>
          <p className="mt-0.5 text-xs">{email} is confirmed for order updates and invoices.</p>
        </div>
      </div>
    );
  }

  async function handleResend() {
    setSending(true);
    setError(null);
    try {
      const data = await apiRequest<{ already_verified: boolean; sent: boolean }>(
        "/api/auth/verify-email",
        { method: "POST" }
      );
      if (data.already_verified) {
        setAlreadyVerified(true);
      } else {
        setSent(true);
      }
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : "We couldn't send the verification email. Please try again."
      );
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="flex flex-wrap items-start justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">
      <div className="flex min-w-0 items-start gap-2">
        <Mail className="mt-0.5 h-4 w-4 shrink-0" />
        <div>
          <p className="font-medium">Verify your email address</p>
          <p className="mt-0.5 text-xs">
            {sent
              ? `We sent a verification link to ${email}. It expires in 24 hours.`
              : `We sent a verification link to ${email} when you signed up. Check your inbox (and spam folder).`}
          </p>
          {error && <p className="mt-1 text-xs font-medium text-destructive">{error}</p>}
        </div>
      </div>
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={handleResend}
        disabled={sending || sent}
        className="shrink-0"
      >
        {sending && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
        {sent ? "Email sent" : "Resend email"}
      </Button>
    </div>
  );
}
