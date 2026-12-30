import type { OrderSummary } from "./checkout.js";

/**
 * Account, post-purchase request, and customer profile contracts
 * (`API_SPEC.md` §5.3, §6; `AUTHORIZATION_SPEC.md` §6).
 */

export const CANCEL_REQUEST_REASONS = [
  { value: "changed_mind", label: "Changed my mind" },
  { value: "ordered_by_mistake", label: "Ordered by mistake" },
  { value: "found_better_price", label: "Found a better price elsewhere" },
  { value: "delivery_taking_too_long", label: "Delivery is taking too long" },
  { value: "other", label: "Other" },
] as const;

export type CancelRequestReason = (typeof CANCEL_REQUEST_REASONS)[number]["value"];
export const CANCEL_REQUEST_REASON_VALUES = CANCEL_REQUEST_REASONS.map(
  (reason) => reason.value
) as CancelRequestReason[];

export const RETURN_REQUEST_REASONS = [
  { value: "damaged_on_arrival", label: "Arrived damaged" },
  { value: "wrong_item", label: "Wrong item delivered" },
  { value: "not_as_described", label: "Not as described" },
  { value: "performance_issue", label: "Performance or hardware issue" },
  { value: "other", label: "Other" },
] as const;

export type ReturnRequestReason = (typeof RETURN_REQUEST_REASONS)[number]["value"];
export const RETURN_REQUEST_REASON_VALUES = RETURN_REQUEST_REASONS.map(
  (reason) => reason.value
) as ReturnRequestReason[];

export type ReturnRequestStatus =
  | "requested"
  | "approved"
  | "rejected"
  | "received"
  | "refunded"
  | "closed";

export type PostPurchaseRequestType = "cancel" | "return";

export interface ReturnRequestSummary {
  id: string;
  order_id: string;
  request_type: PostPurchaseRequestType;
  reason_code: string;
  notes: string | null;
  photo_object_keys: string[];
  status: ReturnRequestStatus;
  decided_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface AccountOrder extends OrderSummary {
  return_requests: ReturnRequestSummary[];
  can_cancel: boolean;
  can_return: boolean;
}

export interface AccountProfile {
  id: string;
  email: string;
  first_name: string | null;
  last_name: string | null;
  phone: string | null;
  email_verified: boolean;
  created_at: string | null;
}

export interface AccountAddress {
  id: string;
  address_name: string | null;
  first_name: string | null;
  last_name: string | null;
  company: string | null;
  address_1: string;
  address_2: string | null;
  city: string;
  province: string | null;
  postal_code: string;
  country_code: string | null;
  phone: string | null;
  is_default_shipping: boolean;
  is_default_billing: boolean;
}

export interface AccountAddressInput {
  address_name?: string | null;
  first_name: string;
  last_name?: string | null;
  company?: string | null;
  address_1: string;
  address_2?: string | null;
  city: string;
  province: string;
  postal_code: string;
  country_code?: string;
  phone?: string | null;
  is_default_shipping?: boolean;
  is_default_billing?: boolean;
}

export interface AuthCustomerResponse {
  customer: AccountProfile;
}

export interface RequestCreatedResponse {
  request_id: string;
  status: "requested";
}

export interface ReturnPhotoUploadResponse {
  upload_url: string;
  object_key: string;
  expires_at: string;
}

/** `POST /store/orders/lookup` response: order summary + short-lived guest token. */
export interface OrderLookupResponse extends OrderSummary {
  lookup_token: string;
}

/** `GET /store/orders/:orderId/invoice` short-lived signed PDF link. */
export interface InvoiceLinkResponse {
  invoice_number: string;
  issued_at: string;
  url: string;
  expires_at: string;
}

export interface AccountOrdersResponse {
  orders: AccountOrder[];
}

export interface AuthSessionResponse {
  customer: AccountProfile;
}
