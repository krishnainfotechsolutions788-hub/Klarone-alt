import type { Metadata } from "next";
import { Header } from "@/components/header";
import { Footer } from "@/components/footer";
import { OrderLookupClient } from "@/components/order-lookup-client";

export const metadata: Metadata = {
  title: "Find your order — Klarone",
  description: "Look up your Klarone order with your order number and email.",
  robots: { index: false, follow: false },
};

export default function OrderLookupPage() {
  return (
    <div className="min-h-screen bg-cream-50">
      <Header />
      <main className="container mx-auto max-w-3xl px-4 py-8">
        <OrderLookupClient />
      </main>
      <Footer />
    </div>
  );
}
