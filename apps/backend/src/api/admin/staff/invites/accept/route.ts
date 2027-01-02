import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { writeAuditLog } from "../../../../../lib/access";
import { CheckoutError, bodyOf, handleRouteError, stringField } from "../../../../../lib/api";
import { acceptStaffInvite } from "../../../../../lib/staff";

/**
 * POST /admin/staff/invites/accept — public token-based onboarding.
 * Pre-auth middleware bypasses admin auth for this path; the handler
 * validates the single-use hashed invite token, creates the Medusa user,
 * registers emailpass credentials and creates the active `staff_profile`.
 */
function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function inviteAcceptPage(token: string): string {
  const safeToken = escapeHtml(token);
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <meta name="robots" content="noindex,nofollow" />
  <title>Accept Klarone admin invite</title>
  <style>
    :root { color-scheme: light; }
    * { box-sizing: border-box; }
    body {
      margin: 0; min-height: 100vh; display: flex; align-items: center; justify-content: center;
      padding: 24px; background: #f4f4f5; color: #18181b;
      font-family: Inter, ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
    }
    .card {
      width: 100%; max-width: 440px; background: #ffffff; border: 1px solid #e4e4e7;
      border-radius: 12px; padding: 32px; box-shadow: 0 8px 24px rgba(24, 24, 27, 0.06);
    }
    h1 { margin: 0 0 8px; font-size: 22px; line-height: 1.25; }
    p { margin: 0 0 20px; color: #52525b; font-size: 14px; line-height: 1.5; }
    label { display: block; margin: 0 0 6px; font-size: 13px; font-weight: 600; }
    input {
      width: 100%; margin: 0 0 16px; padding: 10px 12px; font-size: 14px;
      border: 1px solid #d4d4d8; border-radius: 8px; background: #ffffff; color: #18181b;
    }
    input:focus { outline: 2px solid #60a5fa; outline-offset: 1px; border-color: #60a5fa; }
    button {
      width: 100%; padding: 10px 16px; font-size: 14px; font-weight: 600; color: #ffffff;
      background: #18181b; border: 0; border-radius: 8px; cursor: pointer;
    }
    button:disabled { opacity: 0.6; cursor: not-allowed; }
    .hint { margin: -8px 0 16px; font-size: 12px; color: #71717a; }
    .error {
      display: none; margin: 0 0 16px; padding: 10px 12px; font-size: 13px;
      color: #b91c1c; background: #fef2f2; border: 1px solid #fecaca; border-radius: 8px;
    }
    .error.visible { display: block; }
    .success { display: none; }
    .success.visible { display: block; }
    a.button {
      display: block; width: 100%; padding: 10px 16px; font-size: 14px; font-weight: 600;
      color: #ffffff; background: #18181b; border-radius: 8px; text-align: center;
      text-decoration: none; margin-top: 8px;
    }
  </style>
</head>
<body>
  <main class="card">
    <form id="accept-form" novalidate>
      <h1>Join the Klarone admin</h1>
      <p>Set a password to activate your staff account. This single-use link expires 72 hours after it was sent.</p>
      <div id="error" class="error" role="alert"></div>
      <input type="hidden" id="token" value="${safeToken}" />
      <label for="display-name">Your name (optional)</label>
      <input id="display-name" name="display_name" type="text" autocomplete="name" maxlength="120" placeholder="e.g. Priya Sharma" />
      <label for="password">Password</label>
      <input id="password" name="password" type="password" autocomplete="new-password" minlength="12" required />
      <div class="hint">At least 12 characters. Do not use your email address.</div>
      <label for="confirm">Confirm password</label>
      <input id="confirm" name="confirm" type="password" autocomplete="new-password" minlength="12" required />
      <button id="submit" type="submit">Set password</button>
    </form>
    <div id="success" class="success" role="status">
      <h1>You're all set</h1>
      <p>Your Klarone admin account is active. Sign in with your email and the password you just created.</p>
      <a class="button" href="/app">Sign in to the admin</a>
    </div>
  </main>
  <script>
    (function () {
      var form = document.getElementById("accept-form");
      var errorBox = document.getElementById("error");
      var submit = document.getElementById("submit");
      var success = document.getElementById("success");
      function showError(message) {
        errorBox.textContent = message;
        errorBox.className = "error visible";
      }
      form.addEventListener("submit", function (event) {
        event.preventDefault();
        errorBox.className = "error";
        var token = document.getElementById("token").value;
        var password = document.getElementById("password").value;
        var confirm = document.getElementById("confirm").value;
        var displayName = document.getElementById("display-name").value.trim();
        if (!token) return showError("This invite link is missing its token.");
        if (password.length < 12) return showError("Password must be at least 12 characters.");
        if (password !== confirm) return showError("Passwords do not match.");
        submit.disabled = true;
        submit.textContent = "Creating account...";
        fetch("/admin/staff/invites/accept", {
          method: "POST",
          headers: { "content-type": "application/json", accept: "application/json" },
          body: JSON.stringify({ token: token, password: password, display_name: displayName || undefined }),
        })
          .then(function (response) {
            return response.text().then(function (text) {
              var payload = null;
              try { payload = text ? JSON.parse(text) : null; } catch (e) { payload = null; }
              return { ok: response.ok, status: response.status, payload: payload };
            });
          })
          .then(function (result) {
            if (result.ok) {
              form.style.display = "none";
              success.className = "success visible";
              return;
            }
            var message =
              (result.payload && result.payload.error && result.payload.error.message) ||
              (result.status === 401 ? "This invite link is no longer valid." :
               result.status === 409 ? "This invite has already been used." :
               "Could not create your account. Please try again.");
            showError(message);
          })
          .catch(function () {
            showError("Network error. Check your connection and try again.");
          })
          .then(function () {
            submit.disabled = false;
            submit.textContent = "Set password";
          });
      });
    })();
  </script>
</body>
</html>`;
}

/**
 * GET /admin/staff/invites/accept?token=... - public invite acceptance page.
 * Served directly by the backend so invitees do not need an admin session.
 */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const query = req.query as Record<string, unknown>;
  const token = typeof query.token === "string" ? query.token.trim() : "";
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "no-referrer");
  res.status(200).send(inviteAcceptPage(token));
}

export async function POST(req: MedusaRequest, res: MedusaResponse) {
  try {
    const body = bodyOf(req);
    const token = (stringField(body, "token") ?? "").trim();
    if (!token) {
      throw new CheckoutError("VALIDATION_ERROR", "Invite token is required.", {
        field: "token",
      });
    }
    const password = stringField(body, "password") ?? "";
    const displayName = stringField(body, "display_name") ?? stringField(body, "name");
    const accepted = await acceptStaffInvite(req.scope, {
      token,
      password,
      displayName,
    });
    await writeAuditLog(req.scope, req, {
      actorUserId: accepted.user_id,
      actorRole: accepted.role,
      action: "staff.invite_accepted",
      resourceType: "staff_user",
      resourceId: accepted.user_id,
      after: { email: accepted.email, role: accepted.role, invite_id: accepted.invite_id },
    });
    res.status(201).json({
      user_id: accepted.user_id,
      email: accepted.email,
      role: accepted.role,
      display_name: accepted.display_name,
      message: "Account created. You can now sign in to the admin.",
    });
  } catch (error) {
    handleRouteError(req, res, error);
  }
}

export const AUTHENTICATE = false;
