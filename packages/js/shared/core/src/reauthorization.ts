/**
 * User-credential lifetime and the wire contract for pausing work until the
 * user sends a fresh credential.
 *
 * Databricks Apps forward a short-lived user access token with each request and
 * no refresh token. Work that outlives it can only continue from another
 * authenticated request, so the server suspends and the browser offers Continue.
 *
 * @module
 */

import { z } from "zod";
import { getAccessTokenPayload } from "./token.ts";

/** Suspension reason shared by the tool guard and the approval-card UI. */
export const REAUTH_REQUIRED_REASON = "reauth-required";

/** Persisted when a tool pauses for a fresh user credential. Holds no credential data. */
export const ReauthSuspendPayloadSchema = z
  .object({
    reason: z
      .literal(REAUTH_REQUIRED_REASON)
      .describe("Marks a suspension that a fresh authenticated request resolves."),
    trigger: z
      .enum(["expiring", "rejected"])
      .describe(
        "Whether the credential was too close to expiry to start, or Databricks rejected it.",
      ),
    accepted: z
      .record(z.string(), z.string())
      .optional()
      .describe(
        "Identifiers of work a service already accepted, so continuing reads it instead of repeating it.",
      ),
  })
  .describe("Tool suspension waiting for the same user to continue with a fresh credential.");

/** Persisted when a tool pauses for a fresh user credential. */
export type ReauthSuspendPayload = z.infer<typeof ReauthSuspendPayloadSchema>;

/** Resume data sent by the user's Continue action. */
export const ReauthResumeDataSchema = z
  .object({
    reauthorized: z
      .literal(true)
      .describe("Confirms the resuming request carries the user's current credential."),
  })
  .describe("Continue a tool that was waiting for a fresh user credential.");

/** Resume data sent by the user's Continue action. */
export type ReauthResumeData = z.infer<typeof ReauthResumeDataSchema>;

/**
 * Lifetime assumed for a token without a readable `exp` claim. It is well below
 * the documented one-hour OAuth lifetime because the token's age is unknown.
 */
export const ASSUMED_TOKEN_LIFETIME_MS = 15 * 60_000;

/** Epoch milliseconds when a bearer token expires, or a conservative estimate. */
export function accessTokenExpiresAt(token: string | undefined, now = Date.now()): number {
  const exp = token ? getAccessTokenPayload(token).exp : undefined;
  return typeof exp === "number" && Number.isFinite(exp)
    ? exp * 1_000
    : now + ASSUMED_TOKEN_LIFETIME_MS;
}
