import type { Metadata } from "next";
import type { ReactNode } from "react";
import { Header } from "@/components/header";
import { Footer } from "@/components/footer";

export const metadata: Metadata = {
  title: "Account — Klarone",
  description: "Sign in or create your Klarone account to track orders and invoices.",
  robots: { index: false, follow: false },
};

export default function AccountAuthLayout({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col bg-cream-50">
      <Header />
      <main className="container mx-auto flex max-w-2xl flex-1 items-center justify-center px-4 py-10 sm:py-16">
        {children}
      </main>
      <Footer />
    </div>
  );
}
