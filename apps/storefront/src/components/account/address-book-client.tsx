"use client";

import { useEffect, useState, type FormEvent } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Loader2,
  MapPin,
  Pencil,
  Plus,
  Trash2,
} from "lucide-react";
import { INDIAN_STATES, type AccountAddress } from "@klarone/shared";
import { ApiClientError, apiRequest } from "@/lib/api-client";
import {
  EMPTY_ADDRESS_FORM,
  addressFormToPayload,
  addressToForm,
  validateAddressForm,
  type AddressFormErrors,
  type AddressFormState,
} from "@/lib/account-validation";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

function FieldError({ message }: { message?: string }) {
  if (!message) return null;
  return <p className="mt-1 text-xs text-destructive">{message}</p>;
}

function AddressFields({
  form,
  errors,
  onChange,
}: {
  form: AddressFormState;
  errors: AddressFormErrors;
  onChange: (next: AddressFormState) => void;
}) {
  const set = <K extends keyof AddressFormState>(key: K, value: AddressFormState[K]) =>
    onChange({ ...form, [key]: value });

  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <div className="sm:col-span-2">
        <Label htmlFor="addr_name">Label (optional)</Label>
        <Input
          id="addr_name"
          value={form.address_name}
          onChange={(event) => set("address_name", event.target.value)}
          placeholder="Home, Office…"
          className="mt-1.5"
        />
      </div>
      <div>
        <Label htmlFor="addr_first_name">First name</Label>
        <Input
          id="addr_first_name"
          value={form.first_name}
          onChange={(event) => set("first_name", event.target.value)}
          autoComplete="given-name"
          className="mt-1.5"
          aria-invalid={Boolean(errors.first_name)}
        />
        <FieldError message={errors.first_name} />
      </div>
      <div>
        <Label htmlFor="addr_last_name">Last name</Label>
        <Input
          id="addr_last_name"
          value={form.last_name}
          onChange={(event) => set("last_name", event.target.value)}
          autoComplete="family-name"
          className="mt-1.5"
        />
      </div>
      <div className="sm:col-span-2">
        <Label htmlFor="addr_address_1">Flat, house no., building, street</Label>
        <Input
          id="addr_address_1"
          value={form.address_1}
          onChange={(event) => set("address_1", event.target.value)}
          autoComplete="address-line1"
          className="mt-1.5"
          aria-invalid={Boolean(errors.address_1)}
        />
        <FieldError message={errors.address_1} />
      </div>
      <div className="sm:col-span-2">
        <Label htmlFor="addr_address_2">Area, landmark (optional)</Label>
        <Input
          id="addr_address_2"
          value={form.address_2}
          onChange={(event) => set("address_2", event.target.value)}
          autoComplete="address-line2"
          className="mt-1.5"
        />
      </div>
      <div>
        <Label htmlFor="addr_city">City</Label>
        <Input
          id="addr_city"
          value={form.city}
          onChange={(event) => set("city", event.target.value)}
          autoComplete="address-level2"
          className="mt-1.5"
          aria-invalid={Boolean(errors.city)}
        />
        <FieldError message={errors.city} />
      </div>
      <div>
        <Label htmlFor="addr_province">State</Label>
        <select
          id="addr_province"
          value={form.province}
          onChange={(event) => set("province", event.target.value)}
          className="mt-1.5 flex h-10 w-full rounded-full border border-input bg-background px-4 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
          aria-invalid={Boolean(errors.province)}
        >
          <option value="">Select state…</option>
          {INDIAN_STATES.map((state) => (
            <option key={state.code} value={state.name}>
              {state.name}
            </option>
          ))}
        </select>
        <FieldError message={errors.province} />
      </div>
      <div>
        <Label htmlFor="addr_pincode">PIN code</Label>
        <Input
          id="addr_pincode"
          inputMode="numeric"
          value={form.postal_code}
          onChange={(event) => set("postal_code", event.target.value)}
          autoComplete="postal-code"
          placeholder="400001"
          className="mt-1.5"
          aria-invalid={Boolean(errors.postal_code)}
        />
        <FieldError message={errors.postal_code} />
      </div>
      <div>
        <Label htmlFor="addr_phone">Mobile number (optional)</Label>
        <Input
          id="addr_phone"
          type="tel"
          inputMode="numeric"
          value={form.phone}
          onChange={(event) => set("phone", event.target.value)}
          autoComplete="tel"
          placeholder="10-digit mobile number"
          className="mt-1.5"
          aria-invalid={Boolean(errors.phone)}
        />
        <FieldError message={errors.phone} />
      </div>
      <div className="sm:col-span-2">
        <Label htmlFor="addr_company">Company / GST name (optional)</Label>
        <Input
          id="addr_company"
          value={form.company}
          onChange={(event) => set("company", event.target.value)}
          autoComplete="organization"
          className="mt-1.5"
        />
      </div>
      <div className="sm:col-span-2 flex flex-wrap gap-6">
        <label className="flex items-center gap-2 text-sm text-forest-700">
          <input
            type="checkbox"
            checked={form.is_default_shipping}
            onChange={(event) => set("is_default_shipping", event.target.checked)}
            className="h-4 w-4 rounded border-sage-300"
          />
          Use as default delivery address
        </label>
        <label className="flex items-center gap-2 text-sm text-forest-700">
          <input
            type="checkbox"
            checked={form.is_default_billing}
            onChange={(event) => set("is_default_billing", event.target.checked)}
            className="h-4 w-4 rounded border-sage-300"
          />
          Use as default billing address
        </label>
      </div>
    </div>
  );
}

export function AddressBookClient() {
  const [addresses, setAddresses] = useState<AccountAddress[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [editingId, setEditingId] = useState<"new" | string | null>(null);
  const [form, setForm] = useState<AddressFormState>(EMPTY_ADDRESS_FORM);
  const [errors, setErrors] = useState<AddressFormErrors>({});
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    apiRequest<{ addresses: AccountAddress[] }>("/api/account/addresses", {
      method: "GET",
    })
      .then((data) => {
        if (active) setAddresses(data.addresses);
      })
      .catch((err) => {
        if (!active) return;
        setLoadError(
          err instanceof ApiClientError
            ? err.message
            : "We couldn't load your addresses. Please try again."
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  function openNew() {
    setEditingId("new");
    setForm(EMPTY_ADDRESS_FORM);
    setErrors({});
    setSaveError(null);
    setNotice(null);
  }

  function openEdit(address: AccountAddress) {
    setEditingId(address.id);
    setForm(addressToForm(address));
    setErrors({});
    setSaveError(null);
    setNotice(null);
  }

  function closeForm() {
    setEditingId(null);
    setErrors({});
    setSaveError(null);
  }

  async function handleSave(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const nextErrors = validateAddressForm(form);
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;
    setSaving(true);
    setSaveError(null);
    try {
      const endpoint =
        editingId === "new"
          ? "/api/account/addresses"
          : `/api/account/addresses/${encodeURIComponent(editingId ?? "")}`;
      const data = await apiRequest<{ addresses: AccountAddress[] }>(endpoint, {
        method: "POST",
        body: JSON.stringify(addressFormToPayload(form)),
      });
      setAddresses(data.addresses);
      setEditingId(null);
      setNotice(editingId === "new" ? "Address added." : "Address updated.");
    } catch (err) {
      if (err instanceof ApiClientError && Array.isArray(err.details?.fields)) {
        const serverErrors: AddressFormErrors = {};
        for (const field of err.details.fields) {
          if (typeof field === "string") {
            serverErrors[field as keyof AddressFormState] = "Please check this field.";
          }
        }
        setErrors(serverErrors);
      }
      setSaveError(
        err instanceof ApiClientError
          ? err.message
          : "We couldn't save that address. Please try again."
      );
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(addressId: string) {
    if (!window.confirm("Remove this saved address?")) return;
    setDeletingId(addressId);
    setNotice(null);
    try {
      const data = await apiRequest<{ addresses: AccountAddress[] }>(
        `/api/account/addresses/${encodeURIComponent(addressId)}`,
        { method: "DELETE" }
      );
      setAddresses(data.addresses);
      if (editingId === addressId) setEditingId(null);
      setNotice("Address removed.");
    } catch (err) {
      setLoadError(
        err instanceof ApiClientError
          ? err.message
          : "We couldn't remove that address. Please try again."
      );
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-heading text-2xl font-bold text-forest-950">Addresses</h1>
          <p className="mt-1 text-sm text-forest-600">
            Save delivery addresses to check out faster next time.
          </p>
        </div>
        <Button type="button" onClick={openNew} disabled={editingId !== null}>
          <Plus className="h-4 w-4" /> Add address
        </Button>
      </div>

      {notice && (
        <p className="flex items-center gap-1.5 rounded-xl border border-sage-200 bg-sage-50 px-4 py-3 text-sm text-forest-800">
          <CheckCircle2 className="h-4 w-4" /> {notice}
        </p>
      )}

      {editingId !== null && (
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="font-heading text-xl text-forest-950">
              {editingId === "new" ? "Add a new address" : "Edit address"}
            </CardTitle>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSave} noValidate className="space-y-4">
              <AddressFields form={form} errors={errors} onChange={setForm} />
              {saveError && (
                <p
                  role="alert"
                  className="flex items-start gap-1.5 rounded-xl border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive"
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  {saveError}
                </p>
              )}
              <div className="flex flex-wrap gap-3">
                <Button type="submit" disabled={saving}>
                  {saving && <Loader2 className="h-4 w-4 animate-spin" />}
                  Save address
                </Button>
                <Button type="button" variant="outline" onClick={closeForm} disabled={saving}>
                  Cancel
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      )}

      {loading ? (
        <div className="flex justify-center py-10">
          <Loader2 className="h-6 w-6 animate-spin text-forest-700" />
        </div>
      ) : loadError ? (
        <p
          role="alert"
          className="flex items-start gap-1.5 rounded-xl border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm text-destructive"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" /> {loadError}
        </p>
      ) : addresses.length === 0 && editingId === null ? (
        <Card>
          <CardContent className="flex flex-col items-center gap-3 p-8 text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-full bg-sage-100 text-forest-700">
              <MapPin className="h-5 w-5" />
            </div>
            <p className="text-sm text-forest-600">
              You haven&apos;t saved any addresses yet.
            </p>
            <Button type="button" onClick={openNew}>
              <Plus className="h-4 w-4" /> Add your first address
            </Button>
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2">
          {addresses.map((address) => (
            <Card key={address.id}>
              <CardContent className="space-y-3 p-5">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-sm font-semibold text-forest-950">
                      {address.address_name ||
                        [address.first_name, address.last_name].filter(Boolean).join(" ") ||
                        "Saved address"}
                    </p>
                    <div className="mt-1 flex flex-wrap gap-1.5">
                      {address.is_default_shipping && (
                        <span className="rounded-full bg-sage-100 px-2 py-0.5 text-[11px] font-medium text-forest-800">
                          Default delivery
                        </span>
                      )}
                      {address.is_default_billing && (
                        <span className="rounded-full bg-sage-100 px-2 py-0.5 text-[11px] font-medium text-forest-800">
                          Default billing
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => openEdit(address)}
                      className="rounded-full p-2 text-forest-600 hover:bg-sage-100 hover:text-forest-950"
                      aria-label="Edit address"
                    >
                      <Pencil className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDelete(address.id)}
                      disabled={deletingId === address.id}
                      className="rounded-full p-2 text-forest-600 hover:bg-destructive/10 hover:text-destructive disabled:opacity-50"
                      aria-label="Remove address"
                    >
                      {deletingId === address.id ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <Trash2 className="h-4 w-4" />
                      )}
                    </button>
                  </div>
                </div>
                <address className="text-sm not-italic leading-relaxed text-forest-700">
                  <span className="block font-medium text-forest-950">
                    {[address.first_name, address.last_name].filter(Boolean).join(" ")}
                  </span>
                  <span className="block">{address.address_1}</span>
                  {address.address_2 && <span className="block">{address.address_2}</span>}
                  {address.company && <span className="block">{address.company}</span>}
                  <span className="block">
                    {[address.city, address.province, address.postal_code]
                      .filter(Boolean)
                      .join(", ")}
                  </span>
                  {address.phone && <span className="mt-1 block text-xs">{address.phone}</span>}
                </address>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
