import { tcpPortSchema } from "@dbx-tools/shared-core";
import { z } from "zod";

/** Connection endpoint on the application's existing AppKit server. */
export const LAKEBASE_CONNECTION_ROUTE = "/api/lakebase/connection";

/** Startup configuration for the opt-in Lakebase credential route. */
export const LakebaseCredentialsOptionsSchema = z
  .object({
    bearerTokenFile: z
      .string()
      .trim()
      .min(1)
      .describe("Persistent broker bearer-token file loaded once before the server listens."),
  })
  .strict()
  .describe("Enable credential delivery for the application's configured Lakebase identity.");

/** Startup configuration for the opt-in Lakebase credential route. */
export type LakebaseCredentialsOptions = z.infer<typeof LakebaseCredentialsOptionsSchema>;

/** The credential route accepts no selectors, with an absent or empty JSON body. */
export const LakebaseConnectionRequestSchema = z
  .object({})
  .strict()
  .optional()
  .describe("No request body, or an empty JSON object; identity selectors are not accepted.");

/** Request body accepted by the Lakebase credential route. */
export type LakebaseConnectionRequest = z.infer<typeof LakebaseConnectionRequestSchema>;

/** Successful credential delivery; native Lakebase does not expose expiry metadata. */
export const LakebaseConnectionResponseSchema = z
  .object({
    host: z.string().min(1).describe("Configured PostgreSQL TCP hostname, without a scheme."),
    port: z.number().pipe(tcpPortSchema).describe("Configured PostgreSQL TCP port."),
    database: z.string().min(1).describe("Database name, encoded as the path in uri."),
    user: z.string().min(1).describe("Configured application PostgreSQL identity."),
    password: z
      .string()
      .refine((value) => value.trim().length > 0)
      .describe("Password resolved by the application's captured native Lakebase provider."),
    sslmode: z
      .enum(["disable", "verify-full"])
      .describe("Portable URI TLS mode preserving the native TLS verification requirement."),
    uri: z
      .string()
      .url()
      .startsWith("postgresql://")
      .describe(
        "Complete PostgreSQL URI with encoded credentials, database, and explicit sslmode.",
      ),
  })
  .strict()
  .describe("The configured application's complete Lakebase connection, without expiry metadata.");

/** Successful response from the Lakebase credential route. */
export type LakebaseConnectionResponse = z.infer<typeof LakebaseConnectionResponseSchema>;

/** Sanitized error returned by the credential route itself. */
export const LakebaseCredentialsErrorSchema = z
  .object({
    error: z.string().describe("Public error message without credentials or provider details."),
  })
  .strict()
  .describe("A broker-generated authentication, request, or provider error.");

/** Sanitized error returned by the credential route itself. */
export type LakebaseCredentialsError = z.infer<typeof LakebaseCredentialsErrorSchema>;
