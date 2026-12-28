"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  Building2,
  CheckCircle2,
  CreditCard,
  Loader2,
  Lock,
  MapPin,
  ShieldCheck,
  ShoppingBag,
  Truck,
  Wallet,
} from "lucide-react";
import {
  COD_REASON_MESSAGES,
  INDIAN_STATES,
  checkoutTotals,
  formatInr,
  isValidPincode,
  type CheckoutAddress,
  type CheckoutConfig,
  type CheckoutPrepaidOrderResponse,
  type CheckoutResult,
  type PaymentMethod,
  type ServiceabilityResponse,
} from "@klarone/shared";
import { ApiClientError, apiRequest } from "@/lib/api-client";
import {
  EMPTY_CHECKOUT_FORM,
  findStateName,
  validateCheckoutForm,
  type CheckoutFormErrors,
  type CheckoutFormState,
} from "@/lib/checkout-form";
import {
  rememberOrderEmail,
  rememberSessionEmail,
} from "@/lib/order-session";
import { trackClientEvent } from "@/lib/analytics-client";
import { useCart } from "@/components/cart-provider";
import { PromoCodeForm } from "@/components/promo-code-form";
import { MockPaymentModal } from "@/components/mock-payment-modal";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";

type CheckoutStage =
  | "idle"
  | "creating"
  | "awaiting_payment"
  | "verifying"
  | "placing_cod";

interface RazorpaySuccessResponse {
  razorpay_payment_id: string;
  razorpay_order_id: string;
  razorpay_signature: string;
}

interface RazorpayInstance {
  open: () => void;
  on: (event: string, handler: () => void) => void;
}

interface RazorpayConstructor {
  new (options: Record<string, unknown>): RazorpayInstance;
}

function generateIdempotencyKey(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `idem-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
}

function loadRazorpayScript(): Promise<void> {
  return new Promise((resolve, reject) => {
    if (typeof window === "undefined") {
      reject(new Error("No browser window"));
      return;
    }
    const existingCtor = (window as unknown as { Razorpay?: RazorpayConstructor }).Razorpay;
    if (existingCtor) {
      resolve();
      return;
    }
    const existingScript = document.querySelector<HTMLScriptElement>(
      'script[src="https://checkout.razorpay.com/v1/checkout.js"]'
    );
    const script = existingScript ?? document.createElement("script");
    script.src = "https://checkout.razorpay.com/v1/checkout.js";
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error("Could not load Razorpay checkout"));
    if (!existingScript) document.body.appendChild(script);
  });
}

export function CheckoutClient() {
  const router = useRouter();
  const {
    cart,
    loading: cartLoading,
    refresh,
    clearLocalCart,
  } = useCart();

  const [config, setConfig] = useState<CheckoutConfig | null>(null);
  const [configLoading, setConfigLoading] = useState(true);
  const [configError, setConfigError] = useState<string | null>(null);
  const [configNonce, setConfigNonce] = useState(0);

  const [form, setForm] = useState<CheckoutFormState>(EMPTY_CHECKOUT_FORM);
  const [fieldErrors, setFieldErrors] = useState<CheckoutFormErrors>({});
  const formRef = useRef(form);
  useEffect(() => {
    formRef.current = form;
  }, [form]);

  const [serviceability, setServiceability] = useState<ServiceabilityResponse | null>(null);
  const [pincodeStatus, setPincodeStatus] = useState<"idle" | "checking" | "done" | "error">("idle");
  const [pincodeError, setPincodeError] = useState<string | null>(null);
  const pincodeRequestSeq = useRef(0);

  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>("prepaid");
  const [stage, setStage] = useState<CheckoutStage>("idle");
  const [submitting, setSubmitting] = useState(false);
  const [redirecting, setRedirecting] = useState(false);
  const [orderError, setOrderError] = useState<string | null>(null);
  const [orderRefunded, setOrderRefunded] = useState(false);
  const [paymentAttempt, setPaymentAttempt] = useState<CheckoutPrepaidOrderResponse | null>(null);
  const [showMockModal, setShowMockModal] = useState(false);
  const [paymentWindowClosed, setPaymentWindowClosed] = useState(false);
  const idempotencyRef = useRef<{ prepaid: string | null; cod: string | null }>({
    prepaid: null,
    cod: null,
  });

  useEffect(() => {
    let active = true;
    apiRequest<CheckoutConfig>("/api/checkout/config")
      .then((data) => {
        if (active) setConfig(data);
      })
      .catch((err) => {
        if (active) {
          setConfigError(
            err instanceof ApiClientError
              ? err.message
              : "Checkout is temporarily unavailable. Please try again."
          );
        }
      })
      .finally(() => {
        if (active) setConfigLoading(false);
      });
    return () => {
      active = false;
    };
  }, [configNonce]);

  function retryConfig() {
    setConfigLoading(true);
    setConfigError(null);
    setConfigNonce((n) => n + 1);
  }

  const trackedBeginCheckout = useRef(false);
  useEffect(() => {
    if (!trackedBeginCheckout.current && cart && cart.items.length > 0) {
      trackedBeginCheckout.current = true;
      trackClientEvent("begin_checkout", {
        value: cart.grand_total_paise / 100,
        currency: "INR",
        items: cart.items.map((item) => ({
          item_id: item.variant_id ?? item.id,
          item_name: item.title,
          quantity: item.quantity,
          price: item.unit_price_paise / 100,
        })),
      });
    }
  }, [cart]);

  const serviceable = Boolean(
    serviceability &&
      serviceability.pincode === form.pincode.trim() &&
      serviceability.serviceable
  );
  const codAvailable = Boolean(serviceable && serviceability?.cod.available);

  const selectedCodFee =
    paymentMethod === "cod" && codAvailable
      ? (serviceability?.cod.fee_paise ?? 0)
      : 0;

  const totals = useMemo(() => {
    if (!cart) return null;
    return checkoutTotals({
      item_total_paise: cart.item_total_paise,
      discount_paise: cart.discount_paise,
      shipping_paise: cart.shipping_paise,
      cod_fee_paise: selectedCodFee,
      payment_method: paymentMethod,
    });
  }, [cart, selectedCodFee, paymentMethod]);

  const checkPincodeValue = useCallback(async (pin: string) => {
    const normalized = pin.trim();
    if (!isValidPincode(normalized)) {
      setPincodeError("Enter a valid 6-digit Indian pincode.");
      setPincodeStatus("error");
      setServiceability(null);
      return;
    }
    const seq = ++pincodeRequestSeq.current;
    setPincodeStatus("checking");
    setPincodeError(null);
    try {
      const data = await apiRequest<ServiceabilityResponse>(
        "/api/checkout/serviceability",
        {
          method: "POST",
          body: JSON.stringify({ pincode: normalized }),
        }
      );
      if (seq !== pincodeRequestSeq.current) return;
      if (formRef.current.pincode.trim() !== normalized) return;
      setServiceability(data);
      setPincodeStatus("done");
      setForm((prev) => {
        if (prev.pincode.trim() !== normalized) return prev;
        const resolvedState = data.state
          ? (findStateName(data.state) ?? data.state)
          : prev.state;
        return {
          ...prev,
          city: data.city ?? prev.city,
          state: resolvedState,
        };
      });
      if (!data.serviceable || !data.cod.available) {
        setPaymentMethod((prev) => (prev === "cod" ? "prepaid" : prev));
      }
    } catch (err) {
      if (seq !== pincodeRequestSeq.current) return;
      setServiceability(null);
      setPincodeStatus("error");
      setPincodeError(
        err instanceof ApiClientError
          ? err.message
          : "Couldn't check delivery for this pincode. Please try again."
      );
    }
  }, []);

  function updateField<K extends keyof CheckoutFormState>(
    key: K,
    value: string
  ) {
    setForm((prev) => ({ ...prev, [key]: value }));
    setFieldErrors((prev) => ({ ...prev, [key]: undefined }));
    setOrderError(null);
  }

  function handlePincodeChange(raw: string) {
    const next = raw.replace(/\D/g, "").slice(0, 6);
    pincodeRequestSeq.current += 1;
    setForm((prev) => ({ ...prev, pincode: next }));
    setFieldErrors((prev) => ({ ...prev, pincode: undefined }));
    setServiceability(null);
    setPaymentMethod("prepaid");
    setPincodeStatus("idle");
    setPincodeError(null);
    if (next.length === 6 && isValidPincode(next)) {
      void checkPincodeValue(next);
    }
  }

  function handleOrderPlaced(result: CheckoutResult) {
    const email = result.email || formRef.current.email.trim().toLowerCase();
    rememberOrderEmail(result.order_id, email, result.payment_method);
    setRedirecting(true);
    setPaymentAttempt(null);
    setShowMockModal(false);
    clearLocalCart();
    router.push(
      `/orders/confirmation?order_id=${encodeURIComponent(result.order_id)}`
    );
  }

  function resetPrepaidAttempt() {
    idempotencyRef.current.prepaid = null;
    setPaymentAttempt(null);
    setShowMockModal(false);
    setPaymentWindowClosed(false);
    setOrderError(null);
    setOrderRefunded(false);
    setStage("idle");
    void refresh();
  }

  function handleCheckoutError(err: unknown, method: PaymentMethod) {
    const apiErr = err instanceof ApiClientError ? err : null;
    const reason =
      typeof apiErr?.details?.reason === "string"
        ? apiErr.details.reason
        : undefined;
    const orderId =
      typeof apiErr?.details?.order_id === "string"
        ? apiErr.details.order_id
        : undefined;

    if (apiErr?.code === "CONFLICT" && orderId) {
      rememberOrderEmail(
        orderId,
        formRef.current.email.trim().toLowerCase(),
        method
      );
      setRedirecting(true);
      setPaymentAttempt(null);
      setShowMockModal(false);
      clearLocalCart();
      router.push(
        `/orders/confirmation?order_id=${encodeURIComponent(orderId)}`
      );
      return;
    }

    if (apiErr?.code === "PAYMENT_PENDING" && paymentAttempt) {
      setShowMockModal(false);
      router.push(
        `/orders/pending?session_id=${encodeURIComponent(
          paymentAttempt.checkout_session_id
        )}`
      );
      return;
    }

    if (method === "prepaid") {
      if (
        apiErr?.code === "CART_CHANGED" ||
        reason === "out_of_stock" ||
        reason === "price_changed" ||
        reason === "cart_empty" ||
        reason === "amount_mismatch"
      ) {
        setOrderRefunded(apiErr?.code === "CART_CHANGED");
        idempotencyRef.current.prepaid = null;
        setPaymentAttempt(null);
        void refresh();
      } else if (
        reason &&
        (reason.startsWith("attempt_") ||
          reason === "razorpay_order_create_failed")
      ) {
        idempotencyRef.current.prepaid = null;
        setPaymentAttempt(null);
      }
    } else {
      if (
        apiErr?.code === "COD_NOT_ELIGIBLE" ||
        apiErr?.code === "UNSERVICEABLE_PINCODE" ||
        reason === "out_of_stock" ||
        reason === "cart_empty" ||
        reason === "no_shipping_option"
      ) {
        idempotencyRef.current.cod = null;
        if (
          reason === "out_of_stock" ||
          reason === "cart_empty" ||
          reason === "no_shipping_option"
        ) {
          void refresh();
        }
        if (apiErr?.code === "COD_NOT_ELIGIBLE") {
          void checkPincodeValue(formRef.current.pincode);
        }
      }
    }

    if (method === "prepaid" && apiErr?.code === "CART_CHANGED") {
      setOrderError(
        "We couldn't place your order because stock or pricing changed before payment completed. Your payment has been refunded in full and we've emailed you the details."
      );
    } else {
      setOrderError(
        apiErr?.message ?? "Something went wrong. Please try again."
      );
    }
    setStage("idle");
  }

  async function verifyPrepaidPayment(
    attempt: CheckoutPrepaidOrderResponse,
    payload: {
      razorpay_order_id: string;
      razorpay_payment_id: string;
      razorpay_signature: string;
      mock: boolean;
    }
  ) {
    setSubmitting(true);
    setStage("verifying");
    setOrderError(null);
    setOrderRefunded(false);
    try {
      const result = await apiRequest<CheckoutResult>(
        "/api/checkout/prepaid/verify",
        {
          method: "POST",
          body: JSON.stringify({
            checkout_session_id: attempt.checkout_session_id,
            ...payload,
          }),
        }
      );
      handleOrderPlaced(result);
    } catch (err) {
      handleCheckoutError(err, "prepaid");
    } finally {
      setSubmitting(false);
    }
  }

  async function openRealCheckout(attempt: CheckoutPrepaidOrderResponse) {
    try {
      await loadRazorpayScript();
    } catch {
      setOrderError(
        "Couldn't load the payment window. Check your connection and try again, or choose Cash on Delivery."
      );
      setStage("idle");
      return;
    }
    const ctor = (window as unknown as { Razorpay?: RazorpayConstructor })
      .Razorpay;
    if (!ctor || !attempt.razorpay_key_id) {
      setOrderError(
        "The payment window is unavailable right now. Please try again or choose Cash on Delivery."
      );
      setStage("idle");
      return;
    }
    try {
      const rzp = new ctor({
        key: attempt.razorpay_key_id,
        amount: attempt.amount_paise,
        currency: attempt.currency,
        name: "Klarone",
        description: "Refurbished laptop order",
        order_id: attempt.razorpay_order_id,
        prefill: {
          name: attempt.customer.name,
          email: attempt.customer.email,
          contact: `+91${attempt.customer.phone}`,
        },
        notes: { checkout_session_id: attempt.checkout_session_id },
        theme: { color: "#0b2a1b" },
        handler: (response: RazorpaySuccessResponse) => {
          void verifyPrepaidPayment(attempt, {
            razorpay_order_id:
              response.razorpay_order_id || attempt.razorpay_order_id,
            razorpay_payment_id: response.razorpay_payment_id,
            razorpay_signature: response.razorpay_signature,
            mock: false,
          });
        },
        modal: {
          ondismiss: () => {
            setPaymentWindowClosed(true);
            setStage("idle");
          },
        },
      });
      rzp.on("payment.failed", () => {
        setOrderError(
          "Your payment didn't go through. No money was captured — you can try again or switch to Cash on Delivery."
        );
        setStage("idle");
      });
      rzp.open();
    } catch {
      setOrderError(
        "Couldn't open the payment window. Please try again or choose Cash on Delivery."
      );
      setStage("idle");
    }
  }

  async function payPrepaid(address: CheckoutAddress) {
    if (!idempotencyRef.current.prepaid) {
      idempotencyRef.current.prepaid = generateIdempotencyKey();
    }
    const key = idempotencyRef.current.prepaid;
    setSubmitting(true);
    setStage("creating");
    setOrderError(null);
    setOrderRefunded(false);
    setPaymentWindowClosed(false);
    try {
      const attempt = await apiRequest<CheckoutPrepaidOrderResponse>(
        "/api/checkout/prepaid/order",
        {
          method: "POST",
          headers: { "Idempotency-Key": key },
          body: JSON.stringify({ address }),
        }
      );
      setPaymentAttempt(attempt);
      rememberSessionEmail(attempt.checkout_session_id, address.email);
      setStage("awaiting_payment");
      if (attempt.mock || !attempt.razorpay_key_id) {
        setShowMockModal(true);
      } else {
        await openRealCheckout(attempt);
      }
    } catch (err) {
      handleCheckoutError(err, "prepaid");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleMockSuccess() {
    if (!paymentAttempt) return;
    setSubmitting(true);
    setStage("verifying");
    setOrderError(null);
    setOrderRefunded(false);
    setShowMockModal(false);
    try {
      const mock = await apiRequest<{
        status: string;
        razorpay_order_id: string;
        razorpay_payment_id: string;
        razorpay_signature: string;
        mock: boolean;
      }>("/api/checkout/mock/pay", {
        method: "POST",
        body: JSON.stringify({
          checkout_session_id: paymentAttempt.checkout_session_id,
          outcome: "success",
        }),
      });
      const result = await apiRequest<CheckoutResult>(
        "/api/checkout/prepaid/verify",
        {
          method: "POST",
          body: JSON.stringify({
            checkout_session_id: paymentAttempt.checkout_session_id,
            razorpay_order_id: mock.razorpay_order_id,
            razorpay_payment_id: mock.razorpay_payment_id,
            razorpay_signature: mock.razorpay_signature,
            mock: true,
          }),
        }
      );
      handleOrderPlaced(result);
    } catch (err) {
      handleCheckoutError(err, "prepaid");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleMockFailure() {
    if (!paymentAttempt) return;
    setSubmitting(true);
    setStage("verifying");
    setOrderError(null);
    setShowMockModal(false);
    try {
      await apiRequest("/api/checkout/mock/pay", {
        method: "POST",
        body: JSON.stringify({
          checkout_session_id: paymentAttempt.checkout_session_id,
          outcome: "failure",
        }),
      });
      idempotencyRef.current.prepaid = null;
      setPaymentAttempt(null);
      setOrderError(
        "Your payment didn't go through. No money was captured — you can try again or switch to Cash on Delivery."
      );
      setStage("idle");
      void refresh();
    } catch (err) {
      handleCheckoutError(err, "prepaid");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setOrderError(null);
    setOrderRefunded(false);
    if (!cart || cart.items.length === 0) {
      setOrderError("Your cart is empty. Add a laptop before checking out.");
      return;
    }
    const validation = validateCheckoutForm(form);
    setFieldErrors(validation.errors);
    if (!validation.address) {
      const firstError = Object.keys(validation.errors)[0];
      if (firstError) {
        document.getElementById(firstError)?.focus();
      }
      return;
    }
    if (!serviceable) {
      setOrderError(
        serviceability
          ? "Delivery is not available at this pincode. Try another pincode."
          : "Check delivery availability for your pincode before placing the order."
      );
      return;
    }
    if (paymentMethod === "cod" && !codAvailable) {
      setOrderError(
        serviceability?.cod.reason
          ? COD_REASON_MESSAGES[serviceability.cod.reason]
          : "Cash on Delivery is not available for this order."
      );
      return;
    }

    const address = validation.address;
    if (paymentMethod === "cod") {
      if (!idempotencyRef.current.cod) {
        idempotencyRef.current.cod = generateIdempotencyKey();
      }
      const key = idempotencyRef.current.cod;
      setSubmitting(true);
      setStage("placing_cod");
      try {
        const result = await apiRequest<CheckoutResult>("/api/checkout/cod", {
          method: "POST",
          headers: { "Idempotency-Key": key },
          body: JSON.stringify({ address }),
        });
        handleOrderPlaced(result);
      } catch (err) {
        handleCheckoutError(err, "cod");
      } finally {
        setSubmitting(false);
      }
      return;
    }

    await payPrepaid(address);
  }

  const busy = submitting || stage !== "idle";

  let buttonLabel = "Pay securely";
  if (stage === "creating") buttonLabel = "Preparing payment…";
  else if (stage === "verifying") buttonLabel = "Confirming payment…";
  else if (stage === "awaiting_payment")
    buttonLabel = showMockModal
      ? "Complete payment in test window…"
      : "Complete payment in Razorpay…";
  else if (stage === "placing_cod") buttonLabel = "Placing order…";
  else if (paymentMethod === "cod")
    buttonLabel = orderError ? "Try placing COD order again" : "Place COD order";
  else buttonLabel = orderError ? "Try payment again" : "Pay securely";

  if (redirecting) {
    return (
      <div className="mx-auto max-w-md py-20 text-center">
        <Loader2 className="mx-auto h-8 w-8 animate-spin text-forest-700" />
        <p className="mt-4 font-heading text-xl font-semibold text-forest-950">
          Taking you to your order…
        </p>
      </div>
    );
  }

  if (cartLoading || configLoading) {
    return (
      <div className="mx-auto max-w-5xl">
        <div className="mb-6 h-9 w-56 animate-pulse rounded-full bg-sage-100" />
        <div className="grid gap-8 lg:grid-cols-[1fr_380px]">
          <div className="space-y-4">
            {[0, 1, 2].map((i) => (
              <div key={i} className="h-40 animate-pulse rounded-2xl bg-sage-100" />
            ))}
          </div>
          <div className="h-96 animate-pulse rounded-2xl bg-sage-100" />
        </div>
      </div>
    );
  }

  if (configError) {
    return (
      <div className="mx-auto max-w-lg">
        <Card>
          <CardContent className="p-8 text-center">
            <AlertCircle className="mx-auto h-8 w-8 text-destructive" />
            <h1 className="mt-3 font-heading text-xl font-semibold text-forest-950">
              Checkout is temporarily unavailable
            </h1>
            <p className="mt-2 text-sm text-forest-600">{configError}</p>
            <div className="mt-5 flex justify-center gap-3">
              <Button type="button" onClick={retryConfig}>
                Try again
              </Button>
              <Button asChild variant="outline">
                <Link href="/cart">Back to cart</Link>
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  if (!cart || cart.items.length === 0 || !totals) {
    return (
      <div className="mx-auto max-w-lg">
        <Card>
          <CardContent className="flex flex-col items-center p-8 text-center">
            <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-sage-100 text-forest-700">
              <ShoppingBag className="h-6 w-6" />
            </div>
            <h1 className="font-heading text-xl font-semibold text-forest-950">
              Your cart is empty
            </h1>
            <p className="mt-2 text-sm text-forest-600">
              Add a laptop to your cart before heading to checkout.
            </p>
            <Button asChild className="mt-5">
              <Link href="/laptops">Browse laptops</Link>
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  const etaText = (() => {
    if (!serviceability || !serviceable) return null;
    if (
      serviceability.eta_min_days !== null &&
      serviceability.eta_max_days !== null
    ) {
      return serviceability.eta_min_days === serviceability.eta_max_days
        ? `${serviceability.eta_min_days} day${serviceability.eta_min_days === 1 ? "" : "s"}`
        : `${serviceability.eta_min_days}–${serviceability.eta_max_days} days`;
    }
    return null;
  })();

  const codSummary = (() => {
    if (!serviceability || pincodeStatus === "checking") {
      return "Enter your pincode to check COD availability.";
    }
    if (!serviceable) {
      return "Unavailable for this pincode.";
    }
    if (codAvailable) {
      return "Pay the full amount in cash when your laptop is delivered.";
    }
    if (serviceability.cod.reason) {
      return COD_REASON_MESSAGES[serviceability.cod.reason];
    }
    return "Not available for this order.";
  })();

  const testMode = Boolean(config?.razorpay_mock || config?.shiprocket_mock);

  return (
    <div className="mx-auto max-w-5xl">
      <div className="mb-6">
        <h1 className="flex items-center gap-2 font-heading text-3xl font-bold text-forest-950">
          <Lock className="h-6 w-6 text-forest-700" />
          Secure checkout
        </h1>
        <p className="mt-1 text-sm text-forest-600">
          Enter your delivery details, check your pincode, and pay online or on
          delivery.
        </p>
      </div>

      {testMode && (
        <div className="mb-5 rounded-xl border border-lime-300 bg-lime-300/30 px-4 py-3 text-xs text-forest-800">
          Test mode: payments and delivery checks are simulated in this
          environment. No real money moves.
        </div>
      )}

      <form onSubmit={handleSubmit} noValidate className="grid items-start gap-8 lg:grid-cols-[1fr_380px]">
        <div className="space-y-5">
          {/* Contact */}
          <Card>
            <CardHeader className="pb-4">
              <CardTitle className="flex items-center gap-2 text-base">
                <span className="flex h-6 w-6 items-center justify-center rounded-full bg-forest-950 text-xs font-semibold text-cream-50">
                  1
                </span>
                Contact details
              </CardTitle>
            </CardHeader>
            <CardContent className="grid gap-4 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <Label htmlFor="full_name">Full name</Label>
                <Input
                  id="full_name"
                  name="full_name"
                  autoComplete="name"
                  value={form.full_name}
                  onChange={(e) => updateField("full_name", e.target.value)}
                  placeholder="e.g. Ananya Sharma"
                  aria-invalid={Boolean(fieldErrors.full_name)}
                  className={cn("mt-1.5", fieldErrors.full_name && "border-destructive")}
                />
                {fieldErrors.full_name && (
                  <p className="mt-1 text-xs text-destructive">{fieldErrors.full_name}</p>
                )}
              </div>
              <div>
                <Label htmlFor="phone">Mobile number</Label>
                <Input
                  id="phone"
                  name="phone"
                  type="tel"
                  inputMode="tel"
                  autoComplete="tel"
                  value={form.phone}
                  onChange={(e) => updateField("phone", e.target.value)}
                  placeholder="98765 43210"
                  aria-invalid={Boolean(fieldErrors.phone)}
                  className={cn("mt-1.5", fieldErrors.phone && "border-destructive")}
                />
                {fieldErrors.phone && (
                  <p className="mt-1 text-xs text-destructive">{fieldErrors.phone}</p>
                )}
              </div>
              <div>
                <Label htmlFor="email">Email</Label>
                <Input
                  id="email"
                  name="email"
                  type="email"
                  autoComplete="email"
                  value={form.email}
                  onChange={(e) => updateField("email", e.target.value)}
                  placeholder="you@example.com"
                  aria-invalid={Boolean(fieldErrors.email)}
                  className={cn("mt-1.5", fieldErrors.email && "border-destructive")}
                />
                {fieldErrors.email ? (
                  <p className="mt-1 text-xs text-destructive">{fieldErrors.email}</p>
                ) : (
                  <p className="mt-1 text-xs text-forest-500">
                    Order confirmation and updates are sent here.
                  </p>
                )}
              </div>
            </CardContent>
          </Card>

          {/* Address */}
          <Card>
            <CardHeader className="pb-4">
              <CardTitle className="flex items-center gap-2 text-base">
                <span className="flex h-6 w-6 items-center justify-center rounded-full bg-forest-950 text-xs font-semibold text-cream-50">
                  2
                </span>
                Delivery address
              </CardTitle>
              <CardDescription className="text-xs">
                We deliver across India. Enter your pincode first to check
                delivery and COD availability.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div>
                <Label htmlFor="pincode">Pincode</Label>
                <div className="mt-1.5 flex gap-2">
                  <Input
                    id="pincode"
                    name="pincode"
                    inputMode="numeric"
                    autoComplete="postal-code"
                    value={form.pincode}
                    onChange={(e) => handlePincodeChange(e.target.value)}
                    onBlur={() => {
                      if (
                        form.pincode.length === 6 &&
                        isValidPincode(form.pincode) &&
                        serviceability?.pincode !== form.pincode.trim() &&
                        pincodeStatus !== "checking"
                      ) {
                        void checkPincodeValue(form.pincode);
                      }
                    }}
                    placeholder="6-digit pincode"
                    maxLength={6}
                    aria-invalid={Boolean(fieldErrors.pincode || pincodeError)}
                    className={cn(
                      "max-w-[200px]",
                      (fieldErrors.pincode || pincodeError) && "border-destructive"
                    )}
                  />
                  <Button
                    type="button"
                    variant="outline"
                    disabled={pincodeStatus === "checking"}
                    onClick={() => void checkPincodeValue(form.pincode)}
                  >
                    {pincodeStatus === "checking" ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" />
                        Checking
                      </>
                    ) : (
                      "Check"
                    )}
                  </Button>
                </div>
                {fieldErrors.pincode && (
                  <p className="mt-1 text-xs text-destructive">{fieldErrors.pincode}</p>
                )}
                {pincodeStatus === "checking" && (
                  <p className="mt-2 flex items-center gap-1.5 text-xs text-forest-600">
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    Checking delivery to {form.pincode}…
                  </p>
                )}
                {pincodeStatus === "error" && pincodeError && !fieldErrors.pincode && (
                  <p className="mt-2 flex items-center gap-1.5 text-xs text-destructive">
                    <AlertCircle className="h-3.5 w-3.5" />
                    {pincodeError}
                  </p>
                )}
                {pincodeStatus === "done" && serviceability && serviceable && (
                  <div className="mt-2 rounded-xl border border-sage-200 bg-sage-50 px-3 py-2 text-xs text-forest-800">
                    <p className="flex items-center gap-1.5 font-medium">
                      <CheckCircle2 className="h-3.5 w-3.5 text-forest-700" />
                      Deliverable to {serviceability.city ?? form.city},{" "}
                      {serviceability.state ?? form.state}
                      {etaText ? ` — in ${etaText}` : ""}
                    </p>
                    <p className="mt-1 text-forest-600">
                      {codAvailable
                        ? `Cash on Delivery available. Fee: ${formatInr(serviceability.cod.fee_paise)}.`
                        : serviceability.cod.reason
                          ? COD_REASON_MESSAGES[serviceability.cod.reason]
                          : "Cash on Delivery is not available for this order."}
                    </p>
                  </div>
                )}
                {pincodeStatus === "done" && serviceability && !serviceable && (
                  <div className="mt-2 flex items-start gap-1.5 rounded-xl border border-destructive/30 bg-destructive/5 px-3 py-2 text-xs text-destructive">
                    <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    <span>
                      Delivery is not available at this pincode yet. Try another
                      pincode or contact us for help.
                    </span>
                  </div>
                )}
              </div>

              <div>
                <Label htmlFor="address_line1">Address line 1</Label>
                <Input
                  id="address_line1"
                  name="address_line1"
                  autoComplete="address-line1"
                  value={form.address_line1}
                  onChange={(e) => updateField("address_line1", e.target.value)}
                  placeholder="Flat / house no., building, road"
                  aria-invalid={Boolean(fieldErrors.address_line1)}
                  className={cn("mt-1.5", fieldErrors.address_line1 && "border-destructive")}
                />
                {fieldErrors.address_line1 && (
                  <p className="mt-1 text-xs text-destructive">{fieldErrors.address_line1}</p>
                )}
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <Label htmlFor="address_line2">
                    Address line 2 <span className="text-forest-500">(optional)</span>
                  </Label>
                  <Input
                    id="address_line2"
                    name="address_line2"
                    autoComplete="address-line2"
                    value={form.address_line2}
                    onChange={(e) => updateField("address_line2", e.target.value)}
                    placeholder="Area, locality, apartment"
                    className="mt-1.5"
                  />
                  {fieldErrors.address_line2 && (
                    <p className="mt-1 text-xs text-destructive">{fieldErrors.address_line2}</p>
                  )}
                </div>
                <div>
                  <Label htmlFor="landmark">
                    Landmark <span className="text-forest-500">(optional)</span>
                  </Label>
                  <Input
                    id="landmark"
                    name="landmark"
                    value={form.landmark}
                    onChange={(e) => updateField("landmark", e.target.value)}
                    placeholder="Near metro station, etc."
                    className="mt-1.5"
                  />
                  {fieldErrors.landmark && (
                    <p className="mt-1 text-xs text-destructive">{fieldErrors.landmark}</p>
                  )}
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <Label htmlFor="city">City</Label>
                  <Input
                    id="city"
                    name="city"
                    autoComplete="address-level2"
                    value={form.city}
                    onChange={(e) => updateField("city", e.target.value)}
                    placeholder="City"
                    aria-invalid={Boolean(fieldErrors.city)}
                    className={cn("mt-1.5", fieldErrors.city && "border-destructive")}
                  />
                  {fieldErrors.city && (
                    <p className="mt-1 text-xs text-destructive">{fieldErrors.city}</p>
                  )}
                </div>
                <div>
                  <Label htmlFor="state">State</Label>
                  <select
                    id="state"
                    name="state"
                    value={form.state}
                    onChange={(e) => updateField("state", e.target.value)}
                    aria-invalid={Boolean(fieldErrors.state)}
                    className={cn(
                      "mt-1.5 flex h-10 w-full rounded-full border border-input bg-background px-4 py-2 text-sm focus-visible:border-ring focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50",
                      fieldErrors.state && "border-destructive"
                    )}
                  >
                    <option value="">Select state</option>
                    {INDIAN_STATES.map((state) => (
                      <option key={state.code} value={state.name}>
                        {state.name}
                      </option>
                    ))}
                  </select>
                  {fieldErrors.state && (
                    <p className="mt-1 text-xs text-destructive">{fieldErrors.state}</p>
                  )}
                </div>
              </div>

              <div className="flex items-start gap-2 rounded-xl bg-sage-50 px-3 py-2 text-xs text-forest-600">
                <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                City and state auto-fill when we recognise your pincode. You can
                adjust the city if needed.
              </div>
            </CardContent>
          </Card>

          {/* GST */}
          <Card>
            <CardHeader className="pb-4">
              <CardTitle className="flex items-center gap-2 text-base">
                <Building2 className="h-4 w-4 text-forest-700" />
                Business GST details{" "}
                <span className="text-xs font-normal text-forest-500">(optional)</span>
              </CardTitle>
              <CardDescription className="text-xs">
                Adding a GSTIN? We&apos;ll include it on your tax invoice.
              </CardDescription>
            </CardHeader>
            <CardContent className="grid gap-4 sm:grid-cols-2">
              <div>
                <Label htmlFor="gstin">GSTIN</Label>
                <Input
                  id="gstin"
                  name="gstin"
                  value={form.gstin}
                  onChange={(e) =>
                    updateField("gstin", e.target.value.toUpperCase().slice(0, 15))
                  }
                  placeholder="15-character GSTIN"
                  maxLength={15}
                  autoCapitalize="characters"
                  autoComplete="off"
                  aria-invalid={Boolean(fieldErrors.gstin)}
                  className={cn(
                    "mt-1.5 uppercase",
                    fieldErrors.gstin && "border-destructive"
                  )}
                />
                {fieldErrors.gstin && (
                  <p className="mt-1 text-xs text-destructive">{fieldErrors.gstin}</p>
                )}
              </div>
              <div>
                <Label htmlFor="legal_business_name">Registered business name</Label>
                <Input
                  id="legal_business_name"
                  name="legal_business_name"
                  value={form.legal_business_name}
                  onChange={(e) => updateField("legal_business_name", e.target.value)}
                  placeholder="As printed on your GST certificate"
                  autoComplete="organization"
                  aria-invalid={Boolean(fieldErrors.legal_business_name)}
                  className={cn(
                    "mt-1.5",
                    fieldErrors.legal_business_name && "border-destructive"
                  )}
                />
                {fieldErrors.legal_business_name && (
                  <p className="mt-1 text-xs text-destructive">
                    {fieldErrors.legal_business_name}
                  </p>
                )}
              </div>
            </CardContent>
          </Card>

          {/* Payment */}
          <Card>
            <CardHeader className="pb-4">
              <CardTitle className="flex items-center gap-2 text-base">
                <span className="flex h-6 w-6 items-center justify-center rounded-full bg-forest-950 text-xs font-semibold text-cream-50">
                  3
                </span>
                Payment method
              </CardTitle>
              <CardDescription className="text-xs">
                Pay securely online, or pay cash when your laptop arrives where
                COD is available.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-2">
                <label
                  className={cn(
                    "flex gap-3 rounded-xl border p-4 transition-colors",
                    paymentMethod === "prepaid" && !busy
                      ? "cursor-pointer border-forest-950 bg-sage-50 ring-1 ring-forest-950"
                      : "cursor-pointer border-border bg-white hover:border-forest-700",
                    busy && "cursor-not-allowed opacity-70"
                  )}
                >
                  <input
                    type="radio"
                    name="payment_method"
                    value="prepaid"
                    checked={paymentMethod === "prepaid"}
                    disabled={busy}
                    onChange={() => {
                      setPaymentMethod("prepaid");
                      setOrderError(null);
                    }}
                    className="mt-1 h-4 w-4 accent-forest-950"
                  />
                  <span className="min-w-0">
                    <span className="flex items-center gap-2 text-sm font-semibold text-forest-950">
                      <CreditCard className="h-4 w-4" />
                      Pay online
                    </span>
                    <span className="mt-1 block text-xs text-forest-600">
                      UPI, cards and netbanking via Razorpay. Full amount paid
                      now.
                    </span>
                    <span className="mt-1 block text-xs font-medium text-forest-950">
                      No extra fee
                    </span>
                  </span>
                </label>

                <label
                  className={cn(
                    "flex gap-3 rounded-xl border p-4 transition-colors",
                    !codAvailable && "cursor-not-allowed opacity-70",
                    paymentMethod === "cod" && codAvailable && !busy
                      ? "cursor-pointer border-forest-950 bg-sage-50 ring-1 ring-forest-950"
                      : "border-border bg-white",
                    codAvailable && paymentMethod !== "cod" && !busy
                      ? "cursor-pointer hover:border-forest-700"
                      : ""
                  )}
                >
                  <input
                    type="radio"
                    name="payment_method"
                    value="cod"
                    checked={paymentMethod === "cod"}
                    disabled={!codAvailable || busy}
                    onChange={() => {
                      setPaymentMethod("cod");
                      setOrderError(null);
                    }}
                    className="mt-1 h-4 w-4 accent-forest-950"
                  />
                  <span className="min-w-0">
                    <span className="flex items-center gap-2 text-sm font-semibold text-forest-950">
                      <Wallet className="h-4 w-4" />
                      Cash on Delivery
                    </span>
                    <span className="mt-1 block text-xs text-forest-600">
                      {codSummary}
                    </span>
                    {codAvailable && serviceability && (
                      <span className="mt-1 block text-xs font-medium text-forest-950">
                        COD fee: {formatInr(serviceability.cod.fee_paise)} (added
                        to total)
                      </span>
                    )}
                  </span>
                </label>
              </div>

              {paymentMethod === "prepaid" && (
                <div className="flex items-start gap-2 rounded-xl bg-sage-50 px-3 py-2 text-xs text-forest-600">
                  <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  Your card/UPI details are handled by Razorpay. Klarone never
                  sees or stores them.
                </div>
              )}
              {paymentMethod === "cod" && codAvailable && (
                <div className="flex items-start gap-2 rounded-xl bg-sage-50 px-3 py-2 text-xs text-forest-700">
                  <Wallet className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  <span>
                    You&apos;ll pay{" "}
                    <strong>{formatInr(totals.grand_total_paise)}</strong> on
                    delivery (order total + COD fee). We&apos;ll confirm your
                    COD order within{" "}
                    {config?.cod_confirmation_sla_hours ?? 24} hours; unpaid
                    unconfirmed orders are cancelled automatically.
                  </span>
                </div>
              )}

              {orderError && (
                <div
                  role="alert"
                  className={cn(
                    "rounded-xl border p-4 text-sm",
                    orderRefunded
                      ? "border-amber-300 bg-amber-50 text-amber-900"
                      : "border-destructive/30 bg-destructive/5 text-destructive"
                  )}
                >
                  <div className="flex items-start gap-2">
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                    <div className="space-y-2">
                      <p>{orderError}</p>
                      {paymentAttempt && !orderRefunded && stage === "idle" && (
                        <div className="flex flex-wrap gap-3 text-xs font-medium">
                          <Link
                            href={`/orders/pending?session_id=${encodeURIComponent(
                              paymentAttempt.checkout_session_id
                            )}`}
                            className="underline"
                          >
                            Check payment status
                          </Link>
                          <button
                            type="button"
                            onClick={resetPrepaidAttempt}
                            className="underline"
                          >
                            Start a new payment attempt
                          </button>
                        </div>
                      )}
                      {orderRefunded && (
                        <Link href="/cart" className="text-xs font-medium underline">
                          Review your cart
                        </Link>
                      )}
                    </div>
                  </div>
                </div>
              )}

              {paymentWindowClosed &&
                paymentAttempt &&
                !showMockModal &&
                !orderError &&
                stage === "idle" && (
                  <div className="rounded-xl border border-sage-200 bg-sage-50 p-4 text-sm text-forest-800">
                    <p className="font-medium">Payment window closed.</p>
                    <p className="mt-1 text-xs text-forest-600">
                      If you completed the payment, it will still be confirmed
                      automatically by our payment partner. Check the status
                      before paying again — you won&apos;t be charged twice.
                    </p>
                    <div className="mt-2 flex flex-wrap gap-3 text-xs font-medium">
                      <Link
                        href={`/orders/pending?session_id=${encodeURIComponent(
                          paymentAttempt.checkout_session_id
                        )}`}
                        className="underline"
                      >
                        Check payment status
                      </Link>
                      <button
                        type="button"
                        onClick={resetPrepaidAttempt}
                        className="underline"
                      >
                        Start a new payment attempt
                      </button>
                    </div>
                  </div>
                )}

              <Button
                type="submit"
                size="lg"
                className="w-full"
                disabled={busy || !serviceable || (paymentMethod === "cod" && !codAvailable)}
              >
                {busy && <Loader2 className="h-4 w-4 animate-spin" />}
                {!busy && paymentMethod === "cod" && <Truck className="h-4 w-4" />}
                {!busy && paymentMethod === "prepaid" && <Lock className="h-4 w-4" />}
                {buttonLabel}
              </Button>
              {!serviceable && (
                <p className="text-center text-xs text-forest-500">
                  Check your pincode above to enable payment.
                </p>
              )}
              <p className="text-center text-[11px] text-forest-500">
                By placing your order you agree to Klarone&apos;s terms of
                service and refund policy.
              </p>
            </CardContent>
          </Card>
        </div>

        {/* Order summary */}
        <Card className="lg:sticky lg:top-20">
          <CardHeader className="pb-3">
            <CardTitle className="text-base">Order summary</CardTitle>
            <CardDescription className="text-xs">
              {cart.item_count} item{cart.item_count === 1 ? "" : "s"} · prices
              include GST
            </CardDescription>
          </CardHeader>
          <CardContent>
            <PromoCodeForm className="mb-4" />
            <ul className="space-y-3">
              {cart.items.map((item) => (
                <li key={item.id} className="flex items-start gap-3">
                  <div className="relative h-12 w-16 shrink-0 overflow-hidden rounded-lg border border-sage-200 bg-sage-100">
                    {item.thumbnail ? (
                      <Image
                        src={item.thumbnail}
                        alt={item.title}
                        fill
                        sizes="64px"
                        className="object-contain p-1"
                      />
                    ) : (
                      <div className="flex h-full items-center justify-center text-forest-500">
                        <ShoppingBag className="h-4 w-4" />
                      </div>
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="line-clamp-2 text-xs font-medium text-forest-950">
                      {item.title}
                    </p>
                    {item.variant_title && (
                      <p className="text-[11px] text-forest-600">
                        {item.variant_title}
                      </p>
                    )}
                    <p className="text-[11px] text-forest-600">
                      Qty {item.quantity}
                    </p>
                  </div>
                  <span className="text-xs font-medium text-forest-950">
                    {formatInr(item.total_paise)}
                  </span>
                </li>
              ))}
            </ul>

            <dl className="mt-4 space-y-2.5 border-t border-border pt-4 text-sm">
              <div className="flex justify-between">
                <dt className="text-forest-700">Item total</dt>
                <dd className="font-medium text-forest-950">
                  {formatInr(totals.item_total_paise)}
                </dd>
              </div>
              {totals.discount_paise > 0 && (
                <div className="flex justify-between">
                  <dt className="text-forest-700">Discount</dt>
                  <dd className="font-medium text-forest-950">
                    −{formatInr(totals.discount_paise)}
                  </dd>
                </div>
              )}
              <div className="flex justify-between">
                <dt className="text-forest-700">Delivery</dt>
                <dd className="font-medium text-forest-950">
                  {totals.shipping_paise === 0
                    ? "Free"
                    : formatInr(totals.shipping_paise)}
                </dd>
              </div>
              {totals.cod_fee_paise > 0 && (
                <div className="flex justify-between">
                  <dt className="text-forest-700">COD fee</dt>
                  <dd className="font-medium text-forest-950">
                    {formatInr(totals.cod_fee_paise)}
                  </dd>
                </div>
              )}
              <div className="flex justify-between border-t border-border pt-3 text-base">
                <dt className="font-semibold text-forest-950">Total</dt>
                <dd className="font-heading font-bold text-forest-950">
                  {formatInr(totals.grand_total_paise)}
                </dd>
              </div>
              <div className="flex justify-between rounded-lg bg-sage-50 px-3 py-2 text-xs">
                <dt className="text-forest-700">Payable now</dt>
                <dd className="font-semibold text-forest-950">
                  {formatInr(totals.payable_now_paise)}
                </dd>
              </div>
              <div className="flex justify-between rounded-lg bg-sage-50 px-3 py-2 text-xs">
                <dt className="text-forest-700">Payable on delivery</dt>
                <dd className="font-semibold text-forest-950">
                  {formatInr(totals.payable_on_delivery_paise)}
                </dd>
              </div>
            </dl>

            {serviceable && serviceability && (
              <div className="mt-4 rounded-xl border border-sage-200 bg-white px-3 py-2 text-xs text-forest-700">
                <p className="flex items-center gap-1.5 font-medium text-forest-950">
                  <Truck className="h-3.5 w-3.5" />
                  Delivery to {serviceability.city ?? form.city},{" "}
                  {serviceability.state ?? form.state}
                </p>
                <p className="mt-1 text-forest-600">
                  {etaText
                    ? `Estimated delivery in ${etaText}.`
                    : "Delivery estimate will be shared after confirmation."}{" "}
                  Free standard delivery.
                </p>
              </div>
            )}

            <Link
              href="/cart"
              className="mt-4 block text-center text-xs font-medium text-forest-700 underline-offset-2 hover:underline"
            >
              Edit cart
            </Link>
          </CardContent>
        </Card>
      </form>

      {showMockModal && paymentAttempt && (
        <MockPaymentModal
          attempt={paymentAttempt}
          busy={submitting}
          onSuccess={() => void handleMockSuccess()}
          onFailure={() => void handleMockFailure()}
          onClose={() => {
            if (submitting) return;
            setShowMockModal(false);
            setPaymentWindowClosed(true);
            setStage("idle");
          }}
        />
      )}
    </div>
  );
}
