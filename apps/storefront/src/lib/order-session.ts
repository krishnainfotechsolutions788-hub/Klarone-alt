/**
 * Browser-only handoff between checkout and the guest order pages. The email
 * is never put in a URL; it travels via sessionStorage for the current tab and
 * the confirmation/lookup pages can always ask for it again.
 */
export interface LastOrderInfo {
  order_id: string;
  email: string;
  payment_method: "prepaid" | "cod";
}

export function rememberOrderEmail(
  orderId: string,
  email: string,
  paymentMethod: "prepaid" | "cod"
): void {
  if (typeof window === "undefined") return;
  const normalized = email.trim().toLowerCase();
  if (!normalized) return;
  try {
    window.sessionStorage.setItem(`klarone_order_email:${orderId}`, normalized);
    const last: LastOrderInfo = {
      order_id: orderId,
      email: normalized,
      payment_method: paymentMethod,
    };
    window.sessionStorage.setItem("klarone_last_order", JSON.stringify(last));
  } catch {
    // sessionStorage may be unavailable in private browsing; lookup still works.
  }
}

export function getOrderEmail(orderId: string): string | null {
  if (typeof window === "undefined") return null;
  try {
    const direct = window.sessionStorage.getItem(`klarone_order_email:${orderId}`);
    if (direct) return direct;
    const lastRaw = window.sessionStorage.getItem("klarone_last_order");
    if (lastRaw) {
      const last = JSON.parse(lastRaw) as Partial<LastOrderInfo>;
      if (last.order_id === orderId && typeof last.email === "string") {
        return last.email;
      }
    }
  } catch {
    // ignore malformed/blocked storage
  }
  return null;
}

/**
 * Short-lived guest lookup token (30 min) returned by order lookup. Kept in
 * sessionStorage for this tab only; it authorizes guest invoice + cancellation
 * requests via `Authorization: Bearer <lookup_token>`.
 */
export function rememberLookupToken(orderId: string, token: string): void {
  if (typeof window === "undefined") return;
  const trimmed = token.trim();
  if (!trimmed) return;
  try {
    window.sessionStorage.setItem(`klarone_lookup_token:${orderId}`, trimmed);
  } catch {
    // ignore blocked storage; the guest can look up the order again.
  }
}

export function getLookupToken(orderId: string): string | null {
  if (typeof window === "undefined") return null;
  try {
    return window.sessionStorage.getItem(`klarone_lookup_token:${orderId}`);
  } catch {
    return null;
  }
}

export function rememberSessionEmail(sessionId: string, email: string): void {
  if (typeof window === "undefined") return;
  const normalized = email.trim().toLowerCase();
  if (!normalized) return;
  try {
    window.sessionStorage.setItem(`klarone_session_email:${sessionId}`, normalized);
  } catch {
    // ignore
  }
}

export function getSessionEmail(sessionId: string): string | null {
  if (typeof window === "undefined") return null;
  try {
    return window.sessionStorage.getItem(`klarone_session_email:${sessionId}`);
  } catch {
    return null;
  }
}
