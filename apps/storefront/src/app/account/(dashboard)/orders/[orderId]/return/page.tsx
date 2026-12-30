import type { Metadata } from "next";
import { ReturnRequestClient } from "@/components/account/return-request-client";

export const metadata: Metadata = {
  title: "Request a return — Klarone",
  robots: { index: false, follow: false },
};

export default async function AccountReturnPage({
  params,
}: {
  params: Promise<{ orderId: string }>;
}) {
  const { orderId } = await params;
  return <ReturnRequestClient orderId={decodeURIComponent(orderId)} />;
}
