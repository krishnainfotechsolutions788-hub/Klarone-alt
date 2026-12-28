import {
  INDIAN_STATES,
  isValidEmail,
  isValidGstin,
  isValidPincode,
  normalizeGstin,
  normalizePhone,
  stateCodeForName,
  type CheckoutAddress,
} from "@klarone/shared";

export interface CheckoutFormState {
  full_name: string;
  phone: string;
  email: string;
  address_line1: string;
  address_line2: string;
  landmark: string;
  pincode: string;
  city: string;
  state: string;
  gstin: string;
  legal_business_name: string;
}

export const EMPTY_CHECKOUT_FORM: CheckoutFormState = {
  full_name: "",
  phone: "",
  email: "",
  address_line1: "",
  address_line2: "",
  landmark: "",
  pincode: "",
  city: "",
  state: "",
  gstin: "",
  legal_business_name: "",
};

export type CheckoutFormErrors = Partial<Record<keyof CheckoutFormState, string>>;

export interface CheckoutFormValidation {
  errors: CheckoutFormErrors;
  address: CheckoutAddress | null;
}

export function findStateName(value: string): string | null {
  const normalized = value.trim().toLowerCase();
  if (!normalized) return null;
  const match = INDIAN_STATES.find(
    (state) =>
      state.name.toLowerCase() === normalized || state.code === normalized
  );
  return match?.name ?? null;
}

/**
 * Client-side mirror of backend checkout address validation. Keeps inline
 * errors instant while the server remains the source of truth.
 */
export function validateCheckoutForm(form: CheckoutFormState): CheckoutFormValidation {
  const errors: CheckoutFormErrors = {};

  const fullName = form.full_name.trim();
  if (fullName.length < 2 || fullName.length > 120) {
    errors.full_name = "Enter your full name.";
  }

  const phone = normalizePhone(form.phone);
  if (!phone) {
    errors.phone = "Enter a valid 10-digit Indian mobile number.";
  }

  const email = form.email.trim().toLowerCase();
  if (!isValidEmail(email)) {
    errors.email = "Enter a valid email address.";
  }

  const line1 = form.address_line1.trim();
  if (line1.length < 5 || line1.length > 200) {
    errors.address_line1 = "Enter your street address (house no., building, road).";
  }
  const line2 = form.address_line2.trim();
  if (line2.length > 200) {
    errors.address_line2 = "Address line 2 is too long.";
  }
  const landmark = form.landmark.trim();
  if (landmark.length > 200) {
    errors.landmark = "Landmark is too long.";
  }

  const pincode = form.pincode.trim();
  if (!isValidPincode(pincode)) {
    errors.pincode = "Enter a valid 6-digit Indian pincode.";
  }

  const city = form.city.trim();
  if (city.length < 2 || city.length > 100) {
    errors.city = "Enter your city.";
  }

  const stateName = findStateName(form.state);
  if (!stateName) {
    errors.state = "Select a valid Indian state.";
  }

  const gstinRaw = form.gstin.trim().toUpperCase();
  let gstin: string | null = null;
  if (gstinRaw) {
    if (!isValidGstin(gstinRaw)) {
      errors.gstin = "Enter a valid 15-character GSTIN (including the checksum).";
    } else {
      gstin = normalizeGstin(gstinRaw);
    }
  }

  const legalName = form.legal_business_name.trim();
  if (gstin && legalName.length < 2) {
    errors.legal_business_name = "Business legal name is required when GSTIN is provided.";
  }
  if (legalName.length > 200) {
    errors.legal_business_name = "Business name is too long.";
  }

  if (Object.keys(errors).length > 0 || !phone || !stateName) {
    return { errors, address: null };
  }

  return {
    errors: {},
    address: {
      full_name: fullName,
      phone,
      email,
      address_line1: line1,
      address_line2: line2 || null,
      landmark: landmark || null,
      pincode,
      city,
      state: stateName,
      state_code: stateCodeForName(stateName),
      gstin,
      legal_business_name: gstin ? legalName : legalName || null,
    },
  };
}
