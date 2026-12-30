import type { Metadata } from "next";
import { AccountOrderDetailClient } from "@/components/account/order-detail-client";

export const metadata: Metadata = {
  title: "Order details — Klarone",
  robots: { index: false, follow: false },
};

export default async function AccountOrderPage({
  params,
}: {
  params: Promise<{ orderId: string }>;
}) {
  const { orderId } = await params;
  return <AccountOrderDetailClient orderId={decodeURIComponent(orderId)} />;
}
