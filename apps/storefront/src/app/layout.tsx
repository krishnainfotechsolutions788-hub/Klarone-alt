import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./globals.css";
import { Geist } from "next/font/google";
import { cn } from "@/lib/utils";

const geist = Geist({subsets:['latin'],variable:'--font-sans'});

export const metadata: Metadata = {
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
    <html lang="en" className={cn("font-sans", geist.variable)}>
      <body className="min-h-screen bg-[#F7F5EF] text-[#0B2A1B] antialiased">
        {children}
      </body>
    </html>
  );
}
