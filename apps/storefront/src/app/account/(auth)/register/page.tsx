import type { Metadata } from "next";
import { RegisterForm } from "@/components/account/auth-forms";
import { isGoogleAuthEnabled } from "@/lib/server/auth";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Create account — Klarone",
  robots: { index: false, follow: false },
};

export default async function RegisterPage() {
  const googleEnabled = await isGoogleAuthEnabled();
  return <RegisterForm googleEnabled={googleEnabled} />;
}
