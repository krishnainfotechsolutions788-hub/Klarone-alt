import type { Metadata } from "next";
import { AccountOrdersClient } from "@/components/account/orders-client";

export const metadata: Metadata = {
  title: "Your orders — Klarone",
  robots: { index: false, follow: false },
};

export default function AccountOrdersPage() {
  return <AccountOrdersClient />;
}
