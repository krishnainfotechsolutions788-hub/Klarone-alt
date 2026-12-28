import type { Metadata } from "next";
import { Header } from "@/components/header";
import { Footer } from "@/components/footer";
import { CheckoutClient } from "@/components/checkout-client";

export const metadata: Metadata = {
  title: "Checkout — Klarone",
  description: "Enter delivery details and pay securely or choose Cash on Delivery.",
  robots: { index: false, follow: false },
};

export default function CheckoutPage() {
  return (
    <div className="min-h-screen bg-cream-50">
      <Header />
      <main className="container mx-auto px-4 py-8">
        <CheckoutClient />
      </main>
      <Footer />
    </div>
  );
}
