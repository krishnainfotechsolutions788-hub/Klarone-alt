"use client";

import { useState, type FormEvent } from "react";
import { AlertCircle, CheckCircle2, Loader2 } from "lucide-react";
import { isValidPhone, normalizePhone, type AccountProfile } from "@klarone/shared";
import { ApiClientError, apiRequest } from "@/lib/api-client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export function ProfileForm({ profile }: { profile: AccountProfile }) {
  const [firstName, setFirstName] = useState(profile.first_name ?? "");
  const [lastName, setLastName] = useState(profile.last_name ?? "");
  const [phone, setPhone] = useState(profile.phone ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setSaved(false);
    if (!firstName.trim()) {
      setError("Enter your first name.");
      return;
    }
    if (phone.trim() && !isValidPhone(phone)) {
      setError("Enter a valid 10-digit Indian mobile number.");
      return;
    }
    setSaving(true);
    try {
      await apiRequest<{ customer: AccountProfile }>("/api/account/me", {
        method: "POST",
        body: JSON.stringify({
          first_name: firstName.trim(),
          last_name: lastName.trim(),
          phone: phone.trim() ? normalizePhone(phone) : null,
        }),
      });
      setSaved(true);
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : "We couldn't save your profile. Please try again."
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <Label htmlFor="profile_first_name">First name</Label>
          <Input
            id="profile_first_name"
            value={firstName}
            onChange={(event) => {
              setFirstName(event.target.value);
              setSaved(false);
            }}
            autoComplete="given-name"
            className="mt-1.5"
          />
        </div>
        <div>
          <Label htmlFor="profile_last_name">Last name</Label>
          <Input
            id="profile_last_name"
            value={lastName}
            onChange={(event) => {
              setLastName(event.target.value);
              setSaved(false);
            }}
            autoComplete="family-name"
            className="mt-1.5"
          />
        </div>
      </div>
      <div>
        <Label htmlFor="profile_phone">Mobile number (optional)</Label>
        <Input
          id="profile_phone"
          type="tel"
          inputMode="numeric"
          value={phone}
          onChange={(event) => {
            setPhone(event.target.value);
            setSaved(false);
          }}
          autoComplete="tel"
          placeholder="10-digit mobile number"
          className="mt-1.5 sm:max-w-xs"
        />
      </div>
      <div>
        <Label htmlFor="profile_email">Email</Label>
        <Input
          id="profile_email"
          value={profile.email}
          readOnly
          disabled
          className="mt-1.5 bg-sage-50 sm:max-w-md"
        />
        <p className="mt-1 text-xs text-forest-500">
          Your email is used for sign-in and order updates. Contact support to change it.
        </p>
      </div>
      {error && (
        <p
          role="alert"
          className="flex items-start gap-1.5 rounded-xl border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          {error}
        </p>
      )}
      {saved && (
        <p className="flex items-center gap-1.5 text-sm text-forest-700">
          <CheckCircle2 className="h-4 w-4" /> Profile saved.
        </p>
      )}
      <Button type="submit" disabled={saving}>
        {saving && <Loader2 className="h-4 w-4 animate-spin" />}
        Save changes
      </Button>
    </form>
  );
}
