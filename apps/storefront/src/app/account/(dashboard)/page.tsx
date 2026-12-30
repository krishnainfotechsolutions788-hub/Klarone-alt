import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowRight, MapPin, Package, ShieldCheck } from "lucide-react";
import { getAccountProfile } from "@/lib/server/auth";
import { getServerSessionToken } from "@/lib/server/session";
import { VerifyEmailBanner } from "@/components/account/verify-email-banner";
import { ProfileForm } from "@/components/account/profile-form";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

export const metadata: Metadata = {
  title: "Account overview — Klarone",
  robots: { index: false, follow: false },
};

export default async function AccountOverviewPage() {
  const token = await getServerSessionToken();
  if (!token) redirect("/account/login");

  let profile;
  try {
    profile = await getAccountProfile(token);
  } catch {
    redirect("/account/login?error=session_expired");
  }

  const firstName = profile.first_name?.trim();

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-heading text-2xl font-bold text-forest-950">
          {firstName ? `Hi, ${firstName}` : "Your account"}
        </h1>
        <p className="mt-1 text-sm text-forest-600">
          Manage your details, saved addresses, orders and GST invoices.
        </p>
      </div>

      <VerifyEmailBanner email={profile.email} verified={profile.email_verified} />

      <div className="grid gap-4 sm:grid-cols-2">
        <Card>
          <CardContent className="flex items-start gap-3 p-5">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-sage-100 text-forest-700">
              <Package className="h-5 w-5" />
            </div>
            <div className="min-w-0 flex-1">
              <p className="font-heading text-lg font-semibold text-forest-950">Orders</p>
              <p className="mt-0.5 text-sm text-forest-600">
                Track deliveries, download invoices and request returns.
              </p>
              <Button asChild variant="outline" size="sm" className="mt-3">
                <Link href="/account/orders">
                  View orders <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </Button>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="flex items-start gap-3 p-5">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-sage-100 text-forest-700">
              <MapPin className="h-5 w-5" />
            </div>
            <div className="min-w-0 flex-1">
              <p className="font-heading text-lg font-semibold text-forest-950">
                Saved addresses
              </p>
              <p className="mt-0.5 text-sm text-forest-600">
                Keep delivery addresses handy for a faster checkout.
              </p>
              <Button asChild variant="outline" size="sm" className="mt-3">
                <Link href="/account/addresses">
                  Manage addresses <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2 font-heading text-lg text-forest-950">
            <ShieldCheck className="h-5 w-5" /> Personal details
          </CardTitle>
        </CardHeader>
        <CardContent>
          <ProfileForm profile={profile} />
        </CardContent>
      </Card>
    </div>
  );
}
