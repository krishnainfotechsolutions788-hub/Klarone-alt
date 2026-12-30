"use client";

import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
  Lock,
} from "lucide-react";
import type { AccountProfile } from "@klarone/shared";
import {
  PASSWORD_MIN_LENGTH,
  validateEmailField,
  validatePassword,
} from "@/lib/account-validation";
import { ApiClientError, apiRequest } from "@/lib/api-client";
import { useCart } from "@/components/cart-provider";
import { Button, buttonVariants } from "@/components/ui/button";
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

function safeNextPath(raw: string | undefined | null): string {
  if (!raw) return "/account";
  if (!raw.startsWith("/") || raw.startsWith("//")) return "/account";
  return raw;
}

function GoogleButton() {
  return (
    <a
      href="/api/auth/google"
      className={cn(buttonVariants({ variant: "outline", size: "lg" }), "w-full gap-2")}
    >
      <svg viewBox="0 0 24 24" className="h-4 w-4" aria-hidden="true">
        <path
          fill="#4285F4"
          d="M23.52 12.27c0-.85-.08-1.66-.22-2.45H12v4.64h6.46a5.52 5.52 0 0 1-2.4 3.62v3h3.88c2.27-2.09 3.58-5.17 3.58-8.81Z"
        />
        <path
          fill="#34A853"
          d="M12 24c3.24 0 5.96-1.07 7.94-2.92l-3.88-3c-1.08.72-2.45 1.15-4.06 1.15-3.13 0-5.78-2.11-6.73-4.96H1.26v3.09A12 12 0 0 0 12 24Z"
        />
        <path
          fill="#FBBC05"
          d="M5.27 14.27a7.2 7.2 0 0 1 0-4.54V6.64H1.26a12 12 0 0 0 0 10.72l4.01-3.09Z"
        />
        <path
          fill="#EA4335"
          d="M12 4.77c1.76 0 3.34.61 4.59 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.26 6.64l4.01 3.09C6.22 6.88 8.87 4.77 12 4.77Z"
        />
      </svg>
      Continue with Google
    </a>
  );
}

function Divider() {
  return (
    <div className="flex items-center gap-3 text-xs text-forest-500">
      <span className="h-px flex-1 bg-border" />
      or use email
      <span className="h-px flex-1 bg-border" />
    </div>
  );
}

function ErrorNote({ message }: { message: string }) {
  return (
    <p
      role="alert"
      className="flex items-start gap-1.5 rounded-xl border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive"
    >
      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
      {message}
    </p>
  );
}

function NoticeNote({ message }: { message: string }) {
  return (
    <p className="flex items-start gap-1.5 rounded-xl border border-sage-200 bg-sage-50 px-3 py-2 text-sm text-forest-800">
      <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
      {message}
    </p>
  );
}

function PasswordInput({
  id,
  value,
  onChange,
  autoComplete,
  invalid,
  placeholder,
}: {
  id: string;
  value: string;
  onChange: (value: string) => void;
  autoComplete: string;
  invalid?: boolean;
  placeholder?: string;
}) {
  const [visible, setVisible] = useState(false);
  return (
    <div className="relative mt-1.5">
      <Input
        id={id}
        type={visible ? "text" : "password"}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        autoComplete={autoComplete}
        placeholder={placeholder}
        aria-invalid={Boolean(invalid)}
        className="pr-11"
      />
      <button
        type="button"
        onClick={() => setVisible((current) => !current)}
        aria-label={visible ? "Hide password" : "Show password"}
        className="absolute right-3 top-1/2 -translate-y-1/2 rounded-full p-1 text-forest-600 hover:text-forest-950"
      >
        {visible ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
      </button>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Login
// ---------------------------------------------------------------------------
export function LoginForm({
  googleEnabled,
  nextPath,
  initialError,
  notice,
}: {
  googleEnabled: boolean;
  nextPath?: string | null;
  initialError?: string | null;
  notice?: string | null;
}) {
  const router = useRouter();
  const { refresh } = useCart();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [fieldErrors, setFieldErrors] = useState<{ email?: string; password?: string }>({});
  const [error, setError] = useState<string | null>(initialError ?? null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    const nextErrors: { email?: string; password?: string } = {};
    const emailError = validateEmailField(email);
    if (emailError) nextErrors.email = emailError;
    if (!password) nextErrors.password = "Enter your password.";
    setFieldErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    setSubmitting(true);
    try {
      await apiRequest<{ customer: AccountProfile }>("/api/auth/login", {
        method: "POST",
        body: JSON.stringify({ email: email.trim().toLowerCase(), password }),
      });
      await refresh();
      router.push(safeNextPath(nextPath));
      router.refresh();
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : "We couldn't sign you in right now. Please try again."
      );
      setSubmitting(false);
    }
  }

  return (
    <Card className="mx-auto w-full max-w-md">
      <CardHeader className="space-y-1">
        <div className="mb-2 flex h-11 w-11 items-center justify-center rounded-full bg-sage-100 text-forest-700">
          <Lock className="h-5 w-5" />
        </div>
        <CardTitle className="font-heading text-2xl text-forest-950">Sign in to Klarone</CardTitle>
        <CardDescription>
          Track orders, download GST invoices and raise return requests.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {notice && <NoticeNote message={notice} />}
        {error && <ErrorNote message={error} />}
        {googleEnabled && (
          <>
            <GoogleButton />
            <Divider />
          </>
        )}
        <form onSubmit={handleSubmit} noValidate className="space-y-4">
          <div>
            <Label htmlFor="login_email">Email</Label>
            <Input
              id="login_email"
              type="email"
              autoComplete="email"
              value={email}
              onChange={(event) => {
                setEmail(event.target.value);
                setFieldErrors((prev) => ({ ...prev, email: undefined }));
              }}
              placeholder="you@example.com"
              className="mt-1.5"
              aria-invalid={Boolean(fieldErrors.email)}
            />
            {fieldErrors.email && (
              <p className="mt-1 text-xs text-destructive">{fieldErrors.email}</p>
            )}
          </div>
          <div>
            <div className="flex items-center justify-between">
              <Label htmlFor="login_password">Password</Label>
              <Link
                href="/account/forgot-password"
                className="text-xs font-medium text-forest-700 underline-offset-2 hover:underline"
              >
                Forgot password?
              </Link>
            </div>
            <PasswordInput
              id="login_password"
              value={password}
              onChange={(value) => {
                setPassword(value);
                setFieldErrors((prev) => ({ ...prev, password: undefined }));
              }}
              autoComplete="current-password"
              invalid={Boolean(fieldErrors.password)}
            />
            {fieldErrors.password && (
              <p className="mt-1 text-xs text-destructive">{fieldErrors.password}</p>
            )}
          </div>
          <Button type="submit" size="lg" className="w-full" disabled={submitting}>
            {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
            Sign in
          </Button>
        </form>
        <p className="text-center text-sm text-forest-600">
          New to Klarone?{" "}
          <Link
            href="/account/register"
            className="font-medium text-forest-950 underline-offset-2 hover:underline"
          >
            Create an account
          </Link>
        </p>
        <p className="text-center text-xs text-forest-500">
          Looking for a guest order?{" "}
          <Link href="/orders/lookup" className="underline">
            Find your order
          </Link>
        </p>
      </CardContent>
    </Card>
  );
}

// ---------------------------------------------------------------------------
// Register
// ---------------------------------------------------------------------------
interface RegisterErrors {
  first_name?: string;
  last_name?: string;
  email?: string;
  password?: string;
}

export function RegisterForm({ googleEnabled }: { googleEnabled: boolean }) {
  const router = useRouter();
  const { refresh } = useCart();
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [fieldErrors, setFieldErrors] = useState<RegisterErrors>({});
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    const nextErrors: RegisterErrors = {};
    if (!firstName.trim()) nextErrors.first_name = "Enter your first name.";
    if (!lastName.trim()) nextErrors.last_name = "Enter your last name.";
    const emailError = validateEmailField(email);
    if (emailError) nextErrors.email = emailError;
    const passwordError = validatePassword(password);
    if (passwordError) nextErrors.password = passwordError;
    setFieldErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    setSubmitting(true);
    try {
      await apiRequest<{ customer: AccountProfile }>("/api/auth/register", {
        method: "POST",
        body: JSON.stringify({
          email: email.trim().toLowerCase(),
          password,
          first_name: firstName.trim(),
          last_name: lastName.trim(),
        }),
      });
      await refresh();
      router.push("/account");
      router.refresh();
    } catch (err) {
      if (err instanceof ApiClientError && Array.isArray(err.details?.fields)) {
        const serverErrors: RegisterErrors = {};
        for (const field of err.details.fields) {
          if (field === "email") serverErrors.email = "Check your email address.";
          if (field === "password") serverErrors.password = "Check your password.";
          if (field === "first_name") serverErrors.first_name = "Enter your first name.";
          if (field === "last_name") serverErrors.last_name = "Enter your last name.";
        }
        setFieldErrors(serverErrors);
      }
      setError(
        err instanceof ApiClientError
          ? err.message
          : "We couldn't create your account right now. Please try again."
      );
      setSubmitting(false);
    }
  }

  return (
    <Card className="mx-auto w-full max-w-md">
      <CardHeader className="space-y-1">
        <CardTitle className="font-heading text-2xl text-forest-950">Create your account</CardTitle>
        <CardDescription>
          Save addresses, track orders and get GST invoices in one place.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {error && <ErrorNote message={error} />}
        {googleEnabled && (
          <>
            <GoogleButton />
            <Divider />
          </>
        )}
        <form onSubmit={handleSubmit} noValidate className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <Label htmlFor="reg_first_name">First name</Label>
              <Input
                id="reg_first_name"
                autoComplete="given-name"
                value={firstName}
                onChange={(event) => {
                  setFirstName(event.target.value);
                  setFieldErrors((prev) => ({ ...prev, first_name: undefined }));
                }}
                className="mt-1.5"
                aria-invalid={Boolean(fieldErrors.first_name)}
              />
              {fieldErrors.first_name && (
                <p className="mt-1 text-xs text-destructive">{fieldErrors.first_name}</p>
              )}
            </div>
            <div>
              <Label htmlFor="reg_last_name">Last name</Label>
              <Input
                id="reg_last_name"
                autoComplete="family-name"
                value={lastName}
                onChange={(event) => {
                  setLastName(event.target.value);
                  setFieldErrors((prev) => ({ ...prev, last_name: undefined }));
                }}
                className="mt-1.5"
                aria-invalid={Boolean(fieldErrors.last_name)}
              />
              {fieldErrors.last_name && (
                <p className="mt-1 text-xs text-destructive">{fieldErrors.last_name}</p>
              )}
            </div>
          </div>
          <div>
            <Label htmlFor="reg_email">Email</Label>
            <Input
              id="reg_email"
              type="email"
              autoComplete="email"
              value={email}
              onChange={(event) => {
                setEmail(event.target.value);
                setFieldErrors((prev) => ({ ...prev, email: undefined }));
              }}
              placeholder="you@example.com"
              className="mt-1.5"
              aria-invalid={Boolean(fieldErrors.email)}
            />
            {fieldErrors.email && (
              <p className="mt-1 text-xs text-destructive">{fieldErrors.email}</p>
            )}
          </div>
          <div>
            <Label htmlFor="reg_password">Password</Label>
            <PasswordInput
              id="reg_password"
              value={password}
              onChange={(value) => {
                setPassword(value);
                setFieldErrors((prev) => ({ ...prev, password: undefined }));
              }}
              autoComplete="new-password"
              invalid={Boolean(fieldErrors.password)}
              placeholder={`At least ${PASSWORD_MIN_LENGTH} characters`}
            />
            {fieldErrors.password ? (
              <p className="mt-1 text-xs text-destructive">{fieldErrors.password}</p>
            ) : (
              <p className="mt-1 text-xs text-forest-500">
                Use {PASSWORD_MIN_LENGTH}+ characters with at least one letter and one number.
              </p>
            )}
          </div>
          <Button type="submit" size="lg" className="w-full" disabled={submitting}>
            {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
            Create account
          </Button>
        </form>
        <p className="text-center text-sm text-forest-600">
          Already have an account?{" "}
          <Link
            href="/account/login"
            className="font-medium text-forest-950 underline-offset-2 hover:underline"
          >
            Sign in
          </Link>
        </p>
        <p className="text-center text-xs text-forest-500">
          By creating an account you agree to Klarone&apos;s terms and privacy policy.
        </p>
      </CardContent>
    </Card>
  );
}

// ---------------------------------------------------------------------------
// Forgot password
// ---------------------------------------------------------------------------
export function ForgotPasswordForm() {
  const [email, setEmail] = useState("");
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitError(null);
    const emailError = validateEmailField(email);
    setFieldError(emailError);
    if (emailError) return;
    setSubmitting(true);
    try {
      await apiRequest<{ accepted: boolean }>("/api/auth/forgot-password", {
        method: "POST",
        body: JSON.stringify({ email: email.trim().toLowerCase() }),
      });
      setSubmitted(true);
    } catch (err) {
      setSubmitError(
        err instanceof ApiClientError
          ? err.message
          : "We couldn't send the reset email right now. Please try again."
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Card className="mx-auto w-full max-w-md">
      <CardHeader className="space-y-1">
        <CardTitle className="font-heading text-2xl text-forest-950">Forgot your password?</CardTitle>
        <CardDescription>
          Enter your account email and we&apos;ll send you a link to choose a new password.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {submitted ? (
          <>
            <NoticeNote message="If an account exists for that email, we've sent a password reset link. It expires in 15 minutes." />
            <Button asChild variant="outline" className="w-full">
              <Link href="/account/login">Back to sign in</Link>
            </Button>
          </>
        ) : (
          <form onSubmit={handleSubmit} noValidate className="space-y-4">
            <div>
              <Label htmlFor="forgot_email">Email</Label>
              <Input
                id="forgot_email"
                type="email"
                autoComplete="email"
                value={email}
                onChange={(event) => {
                  setEmail(event.target.value);
                  setFieldError(null);
                }}
                placeholder="you@example.com"
                className="mt-1.5"
                aria-invalid={Boolean(fieldError)}
              />
              {fieldError && <p className="mt-1 text-xs text-destructive">{fieldError}</p>}
            </div>
            {submitError && <ErrorNote message={submitError} />}
            <Button type="submit" size="lg" className="w-full" disabled={submitting}>
              {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
              Send reset link
            </Button>
            <p className="text-center text-sm text-forest-600">
              Remembered it?{" "}
              <Link
                href="/account/login"
                className="font-medium text-forest-950 underline-offset-2 hover:underline"
              >
                Back to sign in
              </Link>
            </p>
          </form>
        )}
      </CardContent>
    </Card>
  );
}

// ---------------------------------------------------------------------------
// Reset password
// ---------------------------------------------------------------------------
export function ResetPasswordForm({ token }: { token: string }) {
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [fieldErrors, setFieldErrors] = useState<{
    password?: string;
    confirmPassword?: string;
  }>({});
  const [error, setError] = useState<string | null>(null);
  const [invalidToken, setInvalidToken] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState(false);

  if (!token) {
    return (
      <Card className="mx-auto w-full max-w-md">
        <CardContent className="space-y-4 p-6 text-center">
          <AlertCircle className="mx-auto h-8 w-8 text-destructive" />
          <h1 className="font-heading text-xl font-semibold text-forest-950">
            This reset link is incomplete
          </h1>
          <p className="text-sm text-forest-600">
            Request a new password reset email and use the latest link.
          </p>
          <Button asChild className="w-full">
            <Link href="/account/forgot-password">Request a new link</Link>
          </Button>
        </CardContent>
      </Card>
    );
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    const nextErrors: { password?: string; confirmPassword?: string } = {};
    const passwordError = validatePassword(password);
    if (passwordError) nextErrors.password = passwordError;
    if (!confirmPassword) {
      nextErrors.confirmPassword = "Re-enter your new password.";
    } else if (confirmPassword !== password) {
      nextErrors.confirmPassword = "Passwords don't match.";
    }
    setFieldErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    setSubmitting(true);
    try {
      await apiRequest<{ reset: boolean }>("/api/auth/reset-password", {
        method: "POST",
        body: JSON.stringify({ token, password }),
      });
      setDone(true);
    } catch (err) {
      if (
        err instanceof ApiClientError &&
        err.details &&
        err.details.reason === "invalid_or_expired_token"
      ) {
        setInvalidToken(true);
      }
      setError(
        err instanceof ApiClientError
          ? err.message
          : "We couldn't reset your password right now. Please try again."
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Card className="mx-auto w-full max-w-md">
      <CardHeader className="space-y-1">
        <CardTitle className="font-heading text-2xl text-forest-950">Choose a new password</CardTitle>
        <CardDescription>
          Your reset link can be used once and expires 15 minutes after it was sent.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {done ? (
          <>
            <NoticeNote message="Your password has been updated. You can now sign in with your new password." />
            <Button asChild size="lg" className="w-full">
              <Link href="/account/login?reset=1">Sign in</Link>
            </Button>
          </>
        ) : (
          <form onSubmit={handleSubmit} noValidate className="space-y-4">
            <div>
              <Label htmlFor="reset_password">New password</Label>
              <PasswordInput
                id="reset_password"
                value={password}
                onChange={(value) => {
                  setPassword(value);
                  setFieldErrors((prev) => ({ ...prev, password: undefined }));
                }}
                autoComplete="new-password"
                invalid={Boolean(fieldErrors.password)}
                placeholder={`At least ${PASSWORD_MIN_LENGTH} characters`}
              />
              {fieldErrors.password ? (
                <p className="mt-1 text-xs text-destructive">{fieldErrors.password}</p>
              ) : (
                <p className="mt-1 text-xs text-forest-500">
                  Use {PASSWORD_MIN_LENGTH}+ characters with at least one letter and one number.
                </p>
              )}
            </div>
            <div>
              <Label htmlFor="reset_confirm">Confirm new password</Label>
              <PasswordInput
                id="reset_confirm"
                value={confirmPassword}
                onChange={(value) => {
                  setConfirmPassword(value);
                  setFieldErrors((prev) => ({ ...prev, confirmPassword: undefined }));
                }}
                autoComplete="new-password"
                invalid={Boolean(fieldErrors.confirmPassword)}
              />
              {fieldErrors.confirmPassword && (
                <p className="mt-1 text-xs text-destructive">{fieldErrors.confirmPassword}</p>
              )}
            </div>
            {error && <ErrorNote message={error} />}
            {invalidToken && (
              <Button asChild variant="outline" className="w-full">
                <Link href="/account/forgot-password">Request a new reset link</Link>
              </Button>
            )}
            <Button type="submit" size="lg" className="w-full" disabled={submitting}>
              {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
              Update password
            </Button>
          </form>
        )}
      </CardContent>
    </Card>
  );
}

// ---------------------------------------------------------------------------
// Verify email
// ---------------------------------------------------------------------------
export function VerifyEmailClient({ token }: { token: string }) {
  const [status, setStatus] = useState<"loading" | "success" | "error">(
    token ? "loading" : "error"
  );
  const [message, setMessage] = useState(
    token ? "Verifying your email address…" : "This verification link is missing its token."
  );

  useEffect(() => {
    if (!token) return;
    let active = true;
    apiRequest<{ verified: boolean; email: string }>("/api/auth/verify-email/confirm", {
      method: "POST",
      body: JSON.stringify({ token }),
    })
      .then((data) => {
        if (!active) return;
        setStatus("success");
        setMessage(`Thanks! ${data.email} is now verified.`);
      })
      .catch((err) => {
        if (!active) return;
        setStatus("error");
        setMessage(
          err instanceof ApiClientError
            ? err.message
            : "We couldn't verify your email. Please try again or request a new link."
        );
      });
    return () => {
      active = false;
    };
  }, [token]);

  return (
    <Card className="mx-auto w-full max-w-md">
      <CardContent className="space-y-4 p-6 text-center">
        {status === "loading" && (
          <>
            <Loader2 className="mx-auto h-8 w-8 animate-spin text-forest-700" />
            <p className="text-sm text-forest-600">{message}</p>
          </>
        )}
        {status === "success" && (
          <>
            <CheckCircle2 className="mx-auto h-8 w-8 text-forest-700" />
            <h1 className="font-heading text-xl font-semibold text-forest-950">Email verified</h1>
            <p className="text-sm text-forest-600">{message}</p>
            <Button asChild className="w-full">
              <Link href="/account">Go to your account</Link>
            </Button>
          </>
        )}
        {status === "error" && (
          <>
            <AlertCircle className="mx-auto h-8 w-8 text-destructive" />
            <h1 className="font-heading text-xl font-semibold text-forest-950">
              Verification link problem
            </h1>
            <p className="text-sm text-forest-600">{message}</p>
            <p className="text-xs text-forest-500">
              Sign in and use &ldquo;Resend email&rdquo; on your account page to get a fresh link.
            </p>
            <Button asChild className="w-full">
              <Link href="/account">Go to your account</Link>
            </Button>
          </>
        )}
      </CardContent>
    </Card>
  );
}
