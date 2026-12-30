import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { Modules } from "@medusajs/framework/utils";
import { createCustomerAccountWorkflow } from "@medusajs/medusa/core-flows";
import { requireInternalKey } from "../../../../../lib/internal-key";
import { handleRouteError, sendError } from "../../../../../lib/api";
import { enforceRateLimit } from "../../../../../lib/rate-limit";
import { readBearerToken, verifyAuthIdentityToken } from "../../../../../lib/auth-tokens";
import { getPg, rowsOf } from "../../../../../lib/pg";

/**
 * POST /store/auth/google/complete (internal)
 *
 * First-time Google sign-ins produce an auth identity without an attached
 * customer. This endpoint creates (or links, by verified email) the customer,
 * associates the auth identity, and lets the storefront refresh the token so
 * it carries `actor_id` (`API_SPEC.md` §3, §6).
 */
export async function POST(req: MedusaRequest, res: MedusaResponse) {
  if (!requireInternalKey(req, res)) return;
  if (!enforceRateLimit(req, res, { name: "google-complete", limit: 20 })) return;
  try {
    const token = readBearerToken(req);
    if (!token) {
      sendError(req, res, "UNAUTHORIZED", "Please sign in again.");
      return;
    }
    const claims = verifyAuthIdentityToken(token);
    if (!claims) {
      sendError(req, res, "UNAUTHORIZED", "Please sign in again.");
      return;
    }
    if (typeof claims.actor_id === "string" && claims.actor_id) {
      res.setHeader("Cache-Control", "no-store");
      res.status(200).json({
        associated: true,
        already_associated: true,
        customer_id: claims.actor_id,
      });
      return;
    }

    const authService: any = req.scope.resolve(Modules.AUTH);
    const authIdentity = await authService.retrieveAuthIdentity(claims.auth_identity_id, {
      relations: ["provider_identities"],
    });
    const existingLinkedId = authIdentity?.app_metadata?.customer_id;
    if (typeof existingLinkedId === "string" && existingLinkedId) {
      res.setHeader("Cache-Control", "no-store");
      res.status(200).json({
        associated: true,
        already_associated: false,
        customer_id: existingLinkedId,
      });
      return;
    }

    const providerIdentities: any[] = Array.isArray(authIdentity?.provider_identities)
      ? authIdentity.provider_identities
      : [];
    const googleIdentity =
      providerIdentities.find((identity) => identity.provider === "google") ??
      providerIdentities[0];
    const meta = (googleIdentity?.user_metadata ?? {}) as Record<string, unknown>;
    const email = String(meta.email ?? "").trim().toLowerCase();
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      sendError(
        req,
        res,
        "UNPROCESSABLE",
        "Google didn't share an email address. Please register with email and password instead."
      );
      return;
    }
    const firstName = String(meta.given_name ?? "").trim();
    const lastName = String(meta.family_name ?? "").trim();

    const pg = getPg(req.scope);
    const existingCustomers = rowsOf<{ id: string; metadata: unknown }>(
      await pg.raw(
        `select id, metadata from "customer"
          where lower(email) = ? and deleted_at is null
          order by created_at asc limit 1`,
        [email]
      )
    );
    let customerId = existingCustomers[0]?.id ?? null;
    const verifiedAt = new Date().toISOString();

    if (customerId) {
      // Link the Google identity to the existing customer and mark the email verified.
      const appMetadata = { ...(authIdentity.app_metadata ?? {}), customer_id: customerId };
      await authService.updateAuthIdentities({
        id: authIdentity.id,
        app_metadata: appMetadata,
      });
      const metadataUpdate = JSON.stringify({
        email_verified: true,
        email_verified_at: verifiedAt,
      });
      await pg.raw(
        `update "customer"
            set metadata = coalesce(metadata, '{}'::jsonb) || ?::jsonb,
                updated_at = now()
          where id = ?`,
        [metadataUpdate, customerId]
      );
    } else {
      const { result: customer } = await createCustomerAccountWorkflow(req.scope).run({
        input: {
          authIdentityId: authIdentity.id,
          customerData: {
            email,
            first_name: firstName || null,
            last_name: lastName || null,
            metadata: { email_verified: true, email_verified_at: verifiedAt },
          },
        },
      });
      customerId = String((customer as any)?.id ?? "");
    }

    if (!customerId) {
      sendError(req, res, "INTERNAL_ERROR", "We couldn't complete Google sign-in. Please try again.");
      return;
    }
    res.setHeader("Cache-Control", "no-store");
    res.status(200).json({
      associated: true,
      already_associated: false,
      customer_id: customerId,
    });
  } catch (error) {
    handleRouteError(req, res, error);
  }
}
