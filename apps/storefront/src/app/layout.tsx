import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./globals.css";
import { Geist, Instrument_Serif } from "next/font/google";
import { cn } from "@/lib/utils";
import { CartProvider } from "@/components/cart-provider";
import { CartSheet } from "@/components/cart-sheet";
import { AiChatProvider } from "@/components/ai/ai-chat-provider";
import { AiSlideOver } from "@/components/ai/ai-slide-over";

const geist = Geist({ subsets: ["latin"], variable: "--font-sans" });
const instrumentSerif = Instrument_Serif({ weight: "400", subsets: ["latin"], variable: "--font-heading" });

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL ?? "https://klarone.in"),
  title: "Klarone — Refurbished laptops, chosen for how you'll use them",
  description:
    "India-first refurbished laptops for college, gaming, office, coding, and creative work. Honest condition, real stock, plain-language help.",
  robots:
    process.env.NEXT_PUBLIC_SITE_ENV === "production"
      ? undefined
      : { index: false, follow: false },
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={cn("font-sans", geist.variable, instrumentSerif.variable)}>
      <body className="min-h-screen bg-cream-50 text-forest-950 antialiased">
        <CartProvider>
          <AiChatProvider>
            {children}
            <CartSheet />
            <AiSlideOver />
          </AiChatProvider>
        </CartProvider>
      </body>
    </html>
  );
}