import { Suspense } from "react";
import type { Metadata } from "next";
import { Loader2 } from "lucide-react";
import { Header } from "@/components/header";
import { Footer } from "@/components/footer";
import { OrderPendingClient } from "@/components/order-pending-client";

export const metadata: Metadata = {
  title: "Confirming your payment — Klarone",
  description: "We're confirming your payment.",
  robots: { index: false, follow: false },
};

export default function OrderPendingPage() {
  return (
    <div className="min-h-screen bg-cream-50">
      <Header />
      <main className="container mx-auto max-w-xl px-4 py-10">
        <Suspense
          fallback={
            <div className="flex justify-center py-20">
              <Loader2 className="h-7 w-7 animate-spin text-forest-700" />
            </div>
          }
        >
          <OrderPendingClient />
        </Suspense>
      </main>
      <Footer />
    </div>
  );
}
