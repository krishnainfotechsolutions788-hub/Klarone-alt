/**
 * API error catalogue (`API_SPEC.md` §9). Keep in sync with the spec.
 */
export const API_ERROR_STATUS = {
  VALIDATION_ERROR: 400,
  UNAUTHORIZED: 401,
  WEBHOOK_SIGNATURE_INVALID: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  CONFLICT: 409,
  PAYMENT_FAILED: 409,
  PAYMENT_PENDING: 409,
  CART_CHANGED: 409,
  UNPROCESSABLE: 422,
  COD_NOT_ELIGIBLE: 422,
  UNSERVICEABLE_PINCODE: 422,
  OUT_OF_STOCK: 422,
  RATE_LIMITED: 429,
  AI_RATE_LIMITED: 429,
  INTERNAL_ERROR: 500,
  SERVICE_UNAVAILABLE: 503,
  AI_UNAVAILABLE: 503,
  AI_KILL_SWITCH: 503,
} as const

export type ApiErrorCode = keyof typeof API_ERROR_STATUS

export interface ApiErrorBody {
  error: {
    code: ApiErrorCode
    message: string
    details?: Record<string, unknown>
    request_id: string
  }
}

export function errorBody(
  code: ApiErrorCode,
  message: string,
  requestId: string,
  details?: Record<string, unknown>
): ApiErrorBody {
  return {
    error: {
      code,
      message,
      ...(details ? { details } : {}),
      request_id: requestId,
    },
  }
}
