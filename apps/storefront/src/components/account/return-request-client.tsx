"use client";

import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  ImagePlus,
  Loader2,
  Trash2,
} from "lucide-react";
import {
  RETURN_REQUEST_REASONS,
  type AccountOrder,
  type RequestCreatedResponse,
  type ReturnPhotoUploadResponse,
} from "@klarone/shared";
import { ApiClientError, apiRequest } from "@/lib/api-client";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/input";

const MAX_PHOTOS = 5;
const MAX_PHOTO_BYTES = 5 * 1024 * 1024;
const ALLOWED_TYPES = ["image/jpeg", "image/png", "image/webp"];

interface UploadedPhoto {
  key: string;
  name: string;
}

function openReturnRequest(order: AccountOrder) {
  return order.return_requests.find(
    (request) =>
      request.request_type === "return" &&
      ["requested", "approved", "received"].includes(request.status)
  );
}

export function ReturnRequestClient({ orderId }: { orderId: string }) {
  const [order, setOrder] = useState<AccountOrder | null>(null);
  const [loadingOrder, setLoadingOrder] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [reasonCode, setReasonCode] = useState("");
  const [notes, setNotes] = useState("");
  const [photos, setPhotos] = useState<UploadedPhoto[]>([]);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [created, setCreated] = useState<RequestCreatedResponse | null>(null);

  useEffect(() => {
    let active = true;
    apiRequest<AccountOrder>(`/api/account/orders/${encodeURIComponent(orderId)}`, {
      method: "GET",
    })
      .then((data) => {
        if (active) setOrder(data);
      })
      .catch((err) => {
        if (!active) return;
        setLoadError(
          err instanceof ApiClientError
            ? err.message
            : "We couldn't load this order. Please try again."
        );
      })
      .finally(() => {
        if (active) setLoadingOrder(false);
      });
    return () => {
      active = false;
    };
  }, [orderId]);

  async function handleFiles(fileList: FileList | null) {
    if (!fileList || fileList.length === 0) return;
    setUploadError(null);
    const incoming = Array.from(fileList);
    if (photos.length + incoming.length > MAX_PHOTOS) {
      setUploadError(`You can attach up to ${MAX_PHOTOS} photos.`);
      return;
    }
    setUploading(true);
    const uploadedNow: UploadedPhoto[] = [];
    try {
      for (const file of incoming) {
        if (!ALLOWED_TYPES.includes(file.type)) {
          throw new Error(`${file.name} isn't a JPEG, PNG, or WebP image.`);
        }
        if (file.size > MAX_PHOTO_BYTES) {
          throw new Error(`${file.name} is larger than 5 MB.`);
        }
        const prepared = await apiRequest<ReturnPhotoUploadResponse>(
          `/api/account/orders/${encodeURIComponent(orderId)}/return-photo`,
          {
            method: "POST",
            body: JSON.stringify({ content_type: file.type }),
          }
        );
        let put: Response;
        try {
          put = await fetch(prepared.upload_url, {
            method: "PUT",
            headers: { "Content-Type": file.type },
            body: file,
          });
        } catch {
          throw new Error(
            "Photo upload failed. You can still submit the request without this photo."
          );
        }
        if (!put.ok) {
          throw new Error(
            "Photo upload failed. You can still submit the request without this photo."
          );
        }
        uploadedNow.push({ key: prepared.object_key, name: file.name });
      }
      setPhotos((prev) => [...prev, ...uploadedNow]);
    } catch (err) {
      if (uploadedNow.length > 0) {
        setPhotos((prev) => [...prev, ...uploadedNow]);
      }
      setUploadError(
        err instanceof Error
          ? err.message
          : "We couldn't upload that photo. You can still submit the request without it."
      );
    } finally {
      setUploading(false);
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!reasonCode) {
      setSubmitError("Please choose a reason for the return.");
      return;
    }
    setSubmitting(true);
    setSubmitError(null);
    try {
      const data = await apiRequest<RequestCreatedResponse>(
        `/api/account/orders/${encodeURIComponent(orderId)}/return-request`,
        {
          method: "POST",
          body: JSON.stringify({
            reason_code: reasonCode,
            notes: notes.trim() || undefined,
            ...(photos.length > 0
              ? { photo_object_keys: photos.map((photo) => photo.key) }
              : {}),
          }),
        }
      );
      setCreated(data);
    } catch (err) {
      setSubmitError(
        err instanceof ApiClientError
          ? err.message
          : "We couldn't submit your return request. Please try again."
      );
    } finally {
      setSubmitting(false);
    }
  }

  if (loadingOrder) {
    return (
      <div className="flex justify-center py-16">
        <Loader2 className="h-6 w-6 animate-spin text-forest-700" />
      </div>
    );
  }

  if (loadError || !order) {
    return (
      <Card>
        <CardContent className="space-y-4 p-6 text-center">
          <AlertCircle className="mx-auto h-8 w-8 text-destructive" />
          <p className="text-sm text-forest-700">{loadError ?? "Order not found."}</p>
          <Button asChild variant="outline">
            <Link href="/account/orders">Back to orders</Link>
          </Button>
        </CardContent>
      </Card>
    );
  }

  const openRequest = openReturnRequest(order);

  if (created || openRequest) {
    const requestId = created?.request_id ?? openRequest?.id ?? "";
    const status = created?.status ?? openRequest?.status ?? "requested";
    return (
      <Card>
        <CardContent className="space-y-4 p-6">
          <div className="flex items-start gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-sage-100 text-forest-700">
              <CheckCircle2 className="h-5 w-5" />
            </div>
            <div>
              <h1 className="font-heading text-xl font-semibold text-forest-950">
                {created ? "Return request received" : "Return request in progress"}
              </h1>
              <p className="mt-1 text-sm text-forest-700">
                {created
                  ? "Our support team will review your request and email you the next steps (pickup and refund)."
                  : "A return request is already open for this order. We'll email you as it progresses."}
              </p>
              <p className="mt-2 text-xs text-forest-600">
                Request ID: <span className="font-mono">{requestId}</span> · Status:{" "}
                <span className="font-medium capitalize">{status}</span>
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-3">
            <Button asChild>
              <Link href={`/account/orders/${encodeURIComponent(orderId)}`}>
                <ArrowLeft className="h-4 w-4" /> Back to order
              </Link>
            </Button>
            <Button asChild variant="outline">
              <Link href="/account/orders">All orders</Link>
            </Button>
          </div>
        </CardContent>
      </Card>
    );
  }

  const eligible = order.can_return;

  return (
    <div className="space-y-4">
      <Link
        href={`/account/orders/${encodeURIComponent(orderId)}`}
        className="inline-flex items-center gap-1.5 text-sm font-medium text-forest-700 hover:text-forest-950"
      >
        <ArrowLeft className="h-4 w-4" /> Back to order
      </Link>
      <Card>
        <CardHeader className="border-b border-border pb-4">
          <CardTitle className="font-heading text-2xl text-forest-950">
            Request a return
          </CardTitle>
          <p className="text-sm text-forest-600">
            Order #{order.display_id ?? order.order_id}
          </p>
        </CardHeader>
        <CardContent className="p-5 sm:p-6">
          {!eligible ? (
            <div className="rounded-xl border border-sage-200 bg-sage-50 px-4 py-3 text-sm text-forest-800">
              This order isn&apos;t eligible for a return request right now. Returns can
              be raised once an order is confirmed and only one return request can be
              open per order.
            </div>
          ) : (
            <form onSubmit={handleSubmit} noValidate className="space-y-5">
              <div>
                <Label htmlFor="return_reason">Why are you returning this order?</Label>
                <select
                  id="return_reason"
                  value={reasonCode}
                  onChange={(event) => {
                    setReasonCode(event.target.value);
                    setSubmitError(null);
                  }}
                  className="mt-1.5 flex h-10 w-full rounded-full border border-input bg-background px-4 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
                  aria-invalid={Boolean(submitError)}
                >
                  <option value="">Select a reason…</option>
                  {RETURN_REQUEST_REASONS.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <Label htmlFor="return_notes">Tell us what happened (optional)</Label>
                <Textarea
                  id="return_notes"
                  value={notes}
                  onChange={(event) => setNotes(event.target.value)}
                  maxLength={2000}
                  placeholder="Describe the issue so our team can help faster…"
                  className="mt-1.5"
                />
              </div>

              <div>
                <Label htmlFor="return_photos">
                  <span className="inline-flex items-center gap-1.5">
                    <ImagePlus className="h-4 w-4" /> Photos (optional, up to 5)
                  </span>
                </Label>
                <input
                  id="return_photos"
                  type="file"
                  multiple
                  accept="image/jpeg,image/png,image/webp"
                  onChange={(event) => {
                    void handleFiles(event.target.files);
                    event.target.value = "";
                  }}
                  disabled={uploading || photos.length >= MAX_PHOTOS}
                  className="mt-2 block w-full text-sm text-forest-700 file:mr-3 file:rounded-full file:border-0 file:bg-sage-100 file:px-4 file:py-2 file:text-sm file:font-medium file:text-forest-950 hover:file:bg-sage-200 disabled:opacity-50"
                />
                <p className="mt-1 text-xs text-forest-500">
                  JPEG, PNG, or WebP, up to 5 MB each.
                </p>
                {uploading && (
                  <p className="mt-2 flex items-center gap-1.5 text-xs text-forest-600">
                    <Loader2 className="h-3.5 w-3.5 animate-spin" /> Uploading photo…
                  </p>
                )}
                {uploadError && (
                  <p role="alert" className="mt-2 text-xs text-destructive">
                    {uploadError}
                  </p>
                )}
                {photos.length > 0 && (
                  <ul className="mt-3 space-y-1.5">
                    {photos.map((photo) => (
                      <li
                        key={photo.key}
                        className="flex items-center justify-between gap-2 rounded-lg border border-sage-200 bg-sage-50 px-3 py-1.5 text-xs text-forest-800"
                      >
                        <span className="truncate">{photo.name}</span>
                        <button
                          type="button"
                          onClick={() =>
                            setPhotos((prev) => prev.filter((item) => item.key !== photo.key))
                          }
                          className="inline-flex items-center gap-1 text-forest-600 hover:text-destructive"
                          aria-label={`Remove ${photo.name}`}
                        >
                          <Trash2 className="h-3.5 w-3.5" /> Remove
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              {submitError && (
                <p
                  role="alert"
                  className="flex items-start gap-1.5 rounded-xl border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive"
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  {submitError}
                </p>
              )}

              <div className="flex flex-wrap gap-3">
                <Button type="submit" disabled={submitting || uploading}>
                  {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
                  Submit return request
                </Button>
                <Button asChild variant="outline">
                  <Link href={`/account/orders/${encodeURIComponent(orderId)}`}>
                    Cancel
                  </Link>
                </Button>
              </div>
              <p className="text-xs text-forest-500">
                Submitting a request doesn&apos;t guarantee a return. Our team reviews
                each request and emails you the decision and next steps.
              </p>
            </form>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
