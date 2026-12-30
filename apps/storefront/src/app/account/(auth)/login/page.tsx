import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { LoginForm } from "@/components/account/auth-forms";
import { getAccountProfile, isGoogleAuthEnabled } from "@/lib/server/auth";
import { getServerSessionToken } from "@/lib/server/session";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Sign in — Klarone",
  robots: { index: false, follow: false },
};

const ERROR_MESSAGES: Record<string, string> = {
  google_unavailable:
    "Google sign-in isn't available right now. Please use email and password.",
  google_failed: "We couldn't complete Google sign-in. Please try again.",
  session_expired: "Your session has expired. Please sign in again.",
};

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const nextPath =
    typeof params.next === "string" && params.next.startsWith("/")
      ? params.next
      : null;

  const existingToken = await getServerSessionToken();
  if (existingToken) {
    try {
      await getAccountProfile(existingToken);
      redirect(nextPath ?? "/account");
    } catch {
      // Stale or invalid session cookie: let the customer sign in again.
    }
  }

  const googleEnabled = await isGoogleAuthEnabled();
  const errorKey = typeof params.error === "string" ? params.error : "";
  const initialError = ERROR_MESSAGES[errorKey] ?? null;
  const notice =
    params.reset === "1"
      ? "Your password has been updated. Sign in with your new password."
      : null;

  return (
    <LoginForm
      googleEnabled={googleEnabled}
      nextPath={nextPath}
      initialError={initialError}
      notice={notice}
    />
  );
}
