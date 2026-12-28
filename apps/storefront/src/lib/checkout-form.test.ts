import { describe, expect, it } from "vitest";
import {
  EMPTY_CHECKOUT_FORM,
  findStateName,
  validateCheckoutForm,
  type CheckoutFormState,
} from "./checkout-form";

const VALID_FORM: CheckoutFormState = {
  ...EMPTY_CHECKOUT_FORM,
  full_name: "Ananya Sharma",
  phone: "+91 98765 43210",
  email: "Ananya@Example.com",
  address_line1: "Flat 4B, Lake View Apartments, MG Road",
  address_line2: "Near Metro Station",
  landmark: "",
  pincode: "400001",
  city: "Mumbai",
  state: "Maharashtra",
  gstin: "",
  legal_business_name: "",
};

describe("validateCheckoutForm", () => {
  it("accepts a valid Indian address and normalizes fields", () => {
    const result = validateCheckoutForm({
      ...VALID_FORM,
      address_line2: "  ",
      landmark: "Opposite post office",
    });

    expect(result.errors).toEqual({});
    expect(result.address).toEqual({
      full_name: "Ananya Sharma",
      phone: "9876543210",
      email: "ananya@example.com",
      address_line1: "Flat 4B, Lake View Apartments, MG Road",
      address_line2: null,
      landmark: "Opposite post office",
      pincode: "400001",
      city: "Mumbai",
      state: "Maharashtra",
      state_code: "27",
      gstin: null,
      legal_business_name: null,
    });
  });

  it("rejects invalid phone, pincode, email and missing address fields", () => {
    const result = validateCheckoutForm({
      ...EMPTY_CHECKOUT_FORM,
      full_name: "A",
      phone: "12345",
      email: "not-an-email",
      address_line1: "abc",
      pincode: "012345",
      city: "",
      state: "",
    });

    expect(result.address).toBeNull();
    expect(result.errors).toMatchObject({
      full_name: expect.any(String),
      phone: expect.any(String),
      email: expect.any(String),
      address_line1: expect.any(String),
      pincode: expect.any(String),
      city: expect.any(String),
      state: expect.any(String),
    });
  });

  it("validates GSTIN checksum and requires a business name with GSTIN", () => {
    const badChecksum = validateCheckoutForm({
      ...VALID_FORM,
      gstin: "27ABCDE1234F1Z9",
      legal_business_name: "Krishna Infotech Pvt Ltd",
    });
    expect(badChecksum.address).toBeNull();
    expect(badChecksum.errors.gstin).toEqual(expect.any(String));

    const missingName = validateCheckoutForm({
      ...VALID_FORM,
      gstin: "27ABCDE1234F1Z0",
      legal_business_name: "",
    });
    expect(missingName.address).toBeNull();
    expect(missingName.errors.legal_business_name).toEqual(expect.any(String));

    const validBusiness = validateCheckoutForm({
      ...VALID_FORM,
      gstin: "27abcde1234f1z0",
      legal_business_name: "Krishna Infotech Pvt Ltd",
    });
    expect(validBusiness.errors).toEqual({});
    expect(validBusiness.address?.gstin).toBe("27ABCDE1234F1Z0");
    expect(validBusiness.address?.legal_business_name).toBe(
      "Krishna Infotech Pvt Ltd"
    );
  });

  it("validates required fields for COD address shape", () => {
    const result = validateCheckoutForm(VALID_FORM);
    expect(result.address?.state_code).toBe("27");
    expect(result.address?.landmark).toBeNull();
  });

  it("resolves state names case-insensitively and by GST code", () => {
    expect(findStateName("maharashtra")).toBe("Maharashtra");
    expect(findStateName("27")).toBe("Maharashtra");
    expect(findStateName("Delhi")).toBe("Delhi");
    expect(findStateName("Not A State")).toBeNull();
    expect(findStateName("")).toBeNull();
  });
});
