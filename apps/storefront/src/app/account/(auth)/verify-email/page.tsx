import type { Metadata } from "next";
import { VerifyEmailClient } from "@/components/account/auth-forms";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Verify email — Klarone",
  robots: { index: false, follow: false },
};

export default async function VerifyEmailPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const token = typeof params.token === "string" ? params.token.trim() : "";
  return <VerifyEmailClient token={token} />;
}
