import type { Metadata } from "next";
import { Header } from "@/components/header";
import { Footer } from "@/components/footer";
import { CartPageClient } from "@/components/cart-page-client";

export const metadata: Metadata = {
  title: "Your cart — Klarone",
  description: "Review your refurbished laptop selection before checkout.",
  robots: { index: false, follow: false },
};

export default function CartPage() {
  return (
    <div className="min-h-screen bg-cream-50">
      <Header />
      <main className="container mx-auto px-4 py-8">
        <CartPageClient />
      </main>
      <Footer />
    </div>
  );
}
