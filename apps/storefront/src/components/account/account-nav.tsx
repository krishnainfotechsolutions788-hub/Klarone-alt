"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import {
  CheckCircle2,
  Loader2,
  LogOut,
  MapPin,
  Package,
  UserRound,
} from "lucide-react";
import type { AccountProfile } from "@klarone/shared";
import { apiRequest } from "@/lib/api-client";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const links = [
  { href: "/account", label: "Overview", icon: UserRound, exact: true },
  { href: "/account/orders", label: "Orders", icon: Package, exact: false },
  { href: "/account/addresses", label: "Addresses", icon: MapPin, exact: false },
];

export function AccountNav({ profile }: { profile: AccountProfile }) {
  const pathname = usePathname();
  const router = useRouter();
  const [signingOut, setSigningOut] = useState(false);
  const displayName = [profile.first_name, profile.last_name].filter(Boolean).join(" ");

  async function handleSignOut() {
    setSigningOut(true);
    try {
      await apiRequest<null>("/api/auth/logout", { method: "POST" });
    } catch {
      // Clearing the cookie is best-effort; navigate regardless.
    } finally {
      setSigningOut(false);
      router.push("/");
      router.refresh();
    }
  }

  return (
    <aside className="space-y-4">
      <div className="rounded-2xl border border-sage-200 bg-white p-5">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-full bg-forest-950 text-sm font-semibold text-cream-50">
            {(displayName || profile.email).slice(0, 1).toUpperCase()}
          </div>
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold text-forest-950">
              {displayName || "Klarone customer"}
            </p>
            <p className="truncate text-xs text-forest-600">{profile.email}</p>
          </div>
        </div>
        <p className="mt-3 inline-flex items-center gap-1 text-[11px] text-forest-600">
          {profile.email_verified ? (
            <>
              <CheckCircle2 className="h-3 w-3 text-forest-700" /> Email verified
            </>
          ) : (
            "Email not verified yet"
          )}
        </p>
      </div>

      <nav className="flex gap-1 overflow-x-auto rounded-2xl border border-sage-200 bg-white p-2 lg:flex-col">
        {links.map((item) => {
          const active = item.exact
            ? pathname === item.href
            : pathname === item.href || pathname.startsWith(`${item.href}/`);
          const Icon = item.icon;
          return (
            <Link
              key={item.href}
              href={item.href}
              className={cn(
                "flex shrink-0 items-center gap-2 rounded-xl px-3 py-2 text-sm font-medium transition-colors",
                active
                  ? "bg-forest-950 text-cream-50"
                  : "text-forest-700 hover:bg-sage-100 hover:text-forest-950"
              )}
            >
              <Icon className="h-4 w-4" />
              {item.label}
            </Link>
          );
        })}
        <Button
          type="button"
          variant="ghost"
          onClick={handleSignOut}
          disabled={signingOut}
          className="justify-start gap-2 rounded-xl px-3 text-sm font-medium text-forest-700 hover:bg-sage-100 hover:text-forest-950"
        >
          {signingOut ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <LogOut className="h-4 w-4" />
          )}
          Sign out
        </Button>
      </nav>
      <p className="hidden px-2 text-xs leading-relaxed text-forest-500 lg:block">
        Need help with an order?{" "}
        <a href="mailto:support@klarone.in" className="underline">
          support@klarone.in
        </a>
      </p>
    </aside>
  );
}
