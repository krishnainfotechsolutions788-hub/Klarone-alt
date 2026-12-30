"use client";

import { useEffect, useState } from "react";
import { Download, Loader2 } from "lucide-react";
import type { InvoiceLinkResponse } from "@klarone/shared";
import { ApiClientError, apiRequest } from "@/lib/api-client";

interface InvoiceDownloadLinkProps {
  orderId: string;
  available: boolean;
  invoiceNumber?: string | null;
  source: "guest" | "account";
  lookupToken?: string | null;
}

/**
 * Fetches a fresh short-lived signed R2 URL on mount and renders the download
 * link. Guest requests authenticate with the lookup token; account requests
 * rely on the httpOnly session cookie.
 */
export function InvoiceDownloadLink({
  orderId,
  available,
  invoiceNumber,
  source,
  lookupToken,
}: InvoiceDownloadLinkProps) {
  const missingToken = source === "guest" && !lookupToken;
  const [url, setUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(available && !missingToken);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!available || missingToken) return;
    let active = true;
    const endpoint =
      source === "guest"
        ? `/api/orders/${encodeURIComponent(orderId)}/invoice`
        : `/api/account/orders/${encodeURIComponent(orderId)}/invoice`;
    apiRequest<InvoiceLinkResponse>(endpoint, {
      method: "GET",
      headers:
        source === "guest" && lookupToken
          ? { Authorization: `Bearer ${lookupToken}` }
          : undefined,
    })
      .then((data) => {
        if (!active) return;
        setUrl(data.url);
      })
      .catch((err) => {
        if (!active) return;
        if (err instanceof ApiClientError && err.status === 404) {
          setError("Your invoice isn't available yet. It will appear here once issued.");
        } else {
          setError(
            err instanceof ApiClientError
              ? err.message
              : "We couldn't prepare your invoice link. Please try again."
          );
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [orderId, available, source, lookupToken, missingToken]);

  if (!available) {
    return (
      <p className="mt-2 text-xs text-forest-600">
        Your GST invoice will be generated after your order is confirmed and will be
        available here and by email.
      </p>
    );
  }

  if (missingToken) {
    return (
      <p className="mt-2 text-xs text-forest-600">
        Look up your order again to download the invoice.
      </p>
    );
  }

  if (loading) {
    return (
      <p className="mt-2 flex items-center gap-1.5 text-xs text-forest-600">
        <Loader2 className="h-3.5 w-3.5 animate-spin" />
        Preparing your invoice…
      </p>
    );
  }

  if (error || !url) {
    return <p className="mt-2 text-xs text-forest-600">{error ?? "Invoice link unavailable."}</p>;
  }

  return (
    <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs text-forest-700">
      <span>Invoice {invoiceNumber ?? ""} is ready.</span>
      <a
        href={url}
        target="_blank"
        rel="noreferrer"
        className="inline-flex items-center gap-1 font-medium text-forest-950 underline"
      >
        <Download className="h-3.5 w-3.5" /> Download invoice PDF
      </a>
    </div>
  );
}
