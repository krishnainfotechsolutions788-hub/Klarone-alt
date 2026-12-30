import type { Metadata } from "next";
import type { ReactNode } from "react";
import { redirect } from "next/navigation";
import { Header } from "@/components/header";
import { Footer } from "@/components/footer";
import { AccountNav } from "@/components/account/account-nav";
import { getAccountProfile } from "@/lib/server/auth";
import { getServerSessionToken } from "@/lib/server/session";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Your account — Klarone",
  robots: { index: false, follow: false },
};

export default async function AccountDashboardLayout({
  children,
}: {
  children: ReactNode;
}) {
  const token = await getServerSessionToken();
  if (!token) {
    redirect("/account/login");
  }

  let profile;
  try {
    profile = await getAccountProfile(token);
  } catch {
    redirect("/account/login?error=session_expired");
  }

  return (
    <div className="flex min-h-screen flex-col bg-cream-50">
      <Header />
      <main className="container mx-auto flex-1 px-4 py-8">
        <div className="grid gap-6 lg:grid-cols-[240px_minmax(0,1fr)] lg:gap-8">
          <AccountNav profile={profile} />
          <div className="min-w-0">{children}</div>
        </div>
      </main>
      <Footer />
    </div>
  );
}
