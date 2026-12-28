import { Suspense } from "react";
import type { Metadata } from "next";
import { Loader2 } from "lucide-react";
import { Header } from "@/components/header";
import { Footer } from "@/components/footer";
import { OrderConfirmationClient } from "@/components/order-confirmation-client";

export const metadata: Metadata = {
  title: "Order confirmation — Klarone",
  description: "Your Klarone order details.",
  robots: { index: false, follow: false },
};

export default function OrderConfirmationPage() {
  return (
    <div className="min-h-screen bg-cream-50">
      <Header />
      <main className="container mx-auto max-w-3xl px-4 py-8">
        <Suspense
          fallback={
            <div className="flex justify-center py-20">
              <Loader2 className="h-7 w-7 animate-spin text-forest-700" />
            </div>
          }
        >
          <OrderConfirmationClient />
        </Suspense>
      </main>
      <Footer />
    </div>
  );
}
