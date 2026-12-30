"use client";

import type { OrderSummary } from "@klarone/shared";
import { OrderSummaryCard } from "@/components/order-summary-card";
import { InvoiceDownloadLink } from "@/components/account/invoice-download-link";
import { CancelRequestForm } from "@/components/account/cancel-request-form";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

/**
 * Guest post-purchase area: order summary with signed invoice download and
 * cancellation request (authenticated with the short-lived lookup token).
 */
export function GuestOrderActions({
  order,
  lookupToken,
}: {
  order: OrderSummary;
  lookupToken: string | null;
}) {
  const canceled =
    order.status === "canceled" || order.status === "cancelled";

  return (
    <div className="space-y-5">
      <OrderSummaryCard
        order={order}
        invoiceAction={
          <InvoiceDownloadLink
            source="guest"
            orderId={order.order_id}
            available={order.invoice.available}
            invoiceNumber={order.invoice.invoice_number}
            lookupToken={lookupToken}
          />
        }
      />

      {!canceled && (
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="font-heading text-lg text-forest-950">
              Need to cancel this order?
            </CardTitle>
            <p className="text-sm text-forest-600">
              You can request a cancellation before the order is dispatched. We&apos;ll
              review it and email you an update.
            </p>
          </CardHeader>
          <CardContent>
            {lookupToken ? (
              <CancelRequestForm
                orderId={order.order_id}
                source="guest"
                lookupToken={lookupToken}
              />
            ) : (
              <p className="text-sm text-forest-600">
                Look up this order again to get a fresh access link before requesting a
                cancellation.
              </p>
            )}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
