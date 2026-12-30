import {
  INDIAN_STATES,
  isValidEmail,
  isValidPhone,
  isValidPincode,
  normalizePhone,
} from "@klarone/shared";

export const PASSWORD_MIN_LENGTH = 8;

export function validatePassword(password: string): string | null {
  if (password.length < PASSWORD_MIN_LENGTH) {
    return `Use at least ${PASSWORD_MIN_LENGTH} characters.`;
  }
  if (!/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) {
    return "Include at least one letter and one number.";
  }
  return null;
}

export function validateEmailField(email: string): string | null {
  if (!email.trim()) return "Enter your email address.";
  if (!isValidEmail(email)) return "Enter a valid email address.";
  return null;
}

export interface AddressFormState {
  address_name: string;
  first_name: string;
  last_name: string;
  company: string;
  address_1: string;
  address_2: string;
  city: string;
  province: string;
  postal_code: string;
  phone: string;
  is_default_shipping: boolean;
  is_default_billing: boolean;
}

export const EMPTY_ADDRESS_FORM: AddressFormState = {
  address_name: "",
  first_name: "",
  last_name: "",
  company: "",
  address_1: "",
  address_2: "",
  city: "",
  province: "",
  postal_code: "",
  phone: "",
  is_default_shipping: false,
  is_default_billing: false,
};

export type AddressFormErrors = Partial<Record<keyof AddressFormState, string>>;

const STATE_NAMES = new Set(INDIAN_STATES.map((state) => state.name));

export function validateAddressForm(form: AddressFormState): AddressFormErrors {
  const errors: AddressFormErrors = {};
  if (!form.first_name.trim()) errors.first_name = "Enter the recipient's first name.";
  if (!form.address_1.trim()) errors.address_1 = "Enter the street address.";
  if (!form.city.trim()) errors.city = "Enter the city.";
  if (!form.province.trim()) {
    errors.province = "Choose a state.";
  } else if (!STATE_NAMES.has(form.province.trim())) {
    errors.province = "Choose a valid Indian state.";
  }
  if (!form.postal_code.trim()) {
    errors.postal_code = "Enter the 6-digit PIN code.";
  } else if (!isValidPincode(form.postal_code)) {
    errors.postal_code = "Enter a valid 6-digit PIN code.";
  }
  if (form.phone.trim() && !isValidPhone(form.phone)) {
    errors.phone = "Enter a valid 10-digit Indian mobile number.";
  }
  return errors;
}

export function addressFormToPayload(form: AddressFormState): Record<string, unknown> {
  return {
    address_name: form.address_name.trim() || null,
    first_name: form.first_name.trim(),
    last_name: form.last_name.trim() || null,
    company: form.company.trim() || null,
    address_1: form.address_1.trim(),
    address_2: form.address_2.trim() || null,
    city: form.city.trim(),
    province: form.province.trim(),
    postal_code: form.postal_code.trim(),
    country_code: "in",
    phone: form.phone.trim() ? normalizePhone(form.phone.trim()) : null,
    is_default_shipping: form.is_default_shipping,
    is_default_billing: form.is_default_billing,
  };
}

export function addressToForm(address: {
  address_name?: string | null;
  first_name?: string | null;
  last_name?: string | null;
  company?: string | null;
  address_1: string;
  address_2?: string | null;
  city: string;
  province?: string | null;
  postal_code: string;
  phone?: string | null;
  is_default_shipping?: boolean;
  is_default_billing?: boolean;
}): AddressFormState {
  return {
    address_name: address.address_name ?? "",
    first_name: address.first_name ?? "",
    last_name: address.last_name ?? "",
    company: address.company ?? "",
    address_1: address.address_1 ?? "",
    address_2: address.address_2 ?? "",
    city: address.city ?? "",
    province: address.province ?? "",
    postal_code: address.postal_code ?? "",
    phone: address.phone ?? "",
    is_default_shipping: Boolean(address.is_default_shipping),
    is_default_billing: Boolean(address.is_default_billing),
  };
}
