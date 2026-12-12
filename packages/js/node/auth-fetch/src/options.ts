/**
 * Auth-proxy configuration.
 *
 * One Zod schema owns validation, defaults, environment names, CLI flags, and
 * the JSON route file shape. Routes and host overrides are file-only because
 * they are structured lists; every scalar is also a flag and an environment
 * variable through `@dbx-tools/cli-args`.
 *
 * @module
 */

import { DatabricksAuthOptionsSchema } from "@dbx-tools/auth";
import {
  DatabricksAddressKindSchema,
  DatabricksOptionsSchema,
  isLoopbackHost,
  listenAddressSchema,
  trimmedTextSchema,
} from "@dbx-tools/shared-core";
import { z } from "zod";
import { WORKSPACE_HEADER_POLICIES } from "./workspace.ts";

/** Default local listener for the proxy. */
export const AUTH_PROXY_DEFAULT_PORT = 8787;

/** Inbound identity headers removed by the `identity` strip preset. */
export const IDENTITY_STRIP_HEADERS = Object.freeze([
  "authorization",
  "cookie",
  "x-databricks-workspace-id",
  "x-forwarded-access-token",
  "x-forwarded-email",
  "x-forwarded-preferred-username",
  "x-forwarded-user",
]);

const toList = (value: unknown) => (typeof value === "string" ? [value] : value);

export const HeaderPolicySchema = z
  .enum(WORKSPACE_HEADER_POLICIES)
  .describe(
    "Credential handling: preserve keeps caller-supplied authorization, replace always overwrites it.",
  );

/** Split a comma list, expand the `identity` preset, and lowercase header names. */
function stripNames(value: unknown): unknown {
  const items = typeof value === "string" ? value.split(",") : value;
  if (!Array.isArray(items)) return items;
  const names = items.flatMap((item) => {
    if (typeof item !== "string") return [item];
    const name = item.trim().toLowerCase();
    return name === "identity" ? IDENTITY_STRIP_HEADERS : name ? [name] : [];
  });
  return [...new Set(names)];
}

export const StripSchema = z
  .preprocess(stripNames, z.array(z.string().min(1)))
  .describe(
    "Inbound header names removed before credentials are applied; `identity` adds the identity preset.",
  );

export const RouteMatchSchema = z
  .object({
    pathPrefix: z
      .preprocess(toList, z.array(z.string().trim().startsWith("/")).min(1))
      .optional()
      .describe("Request path prefixes matched on segment boundaries."),
    host: trimmedTextSchema
      .describe("Inbound Host header the route applies to, without the port.")
      .optional(),
  })
  .strict()
  .describe("Request selector; an empty match catches every request.");

export const RouteSchema = z
  .object({
    match: RouteMatchSchema.default({}),
    upstream: z
      .url({ protocol: /^https$/ })
      .optional()
      .describe("Credentialed HTTPS upstream origin."),
    fallback: z
      .url({ protocol: /^https?$/ })
      .optional()
      .describe("Upstream that receives the request without credentials."),
    profile: trimmedTextSchema
      .describe("Databricks profile for this route; overrides host matching.")
      .optional(),
    policy: HeaderPolicySchema.optional(),
    strip: StripSchema.optional(),
    stripPrefix: z
      .boolean()
      .default(false)
      .describe("Remove the matched path prefix before forwarding."),
    verifyPath: z
      .string()
      .startsWith("/")
      .optional()
      .describe("Path requested during startup verification for this route."),
    headers: z
      .record(z.string(), z.string())
      .optional()
      .describe("Extra static headers applied under the route's credential policy."),
  })
  .strict()
  .refine((route) => Boolean(route.upstream) !== Boolean(route.fallback), {
    message: "A route needs exactly one of upstream or fallback.",
    path: ["upstream"],
  })
  .describe("One ordered routing rule.");

export const HostOverrideSchema = z
  .object({
    host: z
      .preprocess(
        (value) => (typeof value === "string" ? value.trim().toLowerCase() : value),
        z.string().min(1),
      )
      .describe("Hostname the proxy should treat as a Databricks upstream."),
    kind: DatabricksAddressKindSchema.default("workspace"),
    workspaceId: trimmedTextSchema.describe("Workspace id for profile matching.").optional(),
    profile: trimmedTextSchema.describe("Databricks profile for this host.").optional(),
  })
  .strict()
  .describe("A host the shared Databricks address parser cannot recognize by name.");

const AuthProxyShape = {
  listen: listenAddressSchema({ host: "127.0.0.1", port: AUTH_PROXY_DEFAULT_PORT }).describe(
    "Auth-proxy listener address.",
  ),
  // Not DATABRICKS_CONFIG_PROFILE: a project's ambient profile must not pin a
  // proxy that selects profiles by upstream host.
  profile: trimmedTextSchema
    .describe("Static Databricks profile for every credentialed request; overrides host matching.")
    .optional()
    .meta({ env: "AUTH_PROXY_PROFILE" }),
  fallbackProfile: DatabricksOptionsSchema.shape.profile.describe(
    "Profile used only when no explicit profile, host override, host, or workspace id selects one.",
  ),
  preferAuthType: DatabricksAuthOptionsSchema.shape.preferAuthType,
  configFile: DatabricksOptionsSchema.shape.configFile,
  upstream: z
    .url({ protocol: /^https$/ })
    .optional()
    .describe("Static HTTPS upstream; every request is forwarded to it.")
    .meta({ env: "AUTH_PROXY_UPSTREAM" }),
  routes: z
    .array(RouteSchema)
    .default([])
    .describe("Ordered routing rules evaluated before dynamic routing.")
    .meta({ flag: false }),
  hosts: z
    .array(HostOverrideSchema)
    .default([])
    .describe("Additional Databricks hosts such as private-link or custom app domains.")
    .meta({ flag: false }),
  pathHost: z
    .boolean()
    .optional()
    .describe(
      "Route /<databricks-host>/<path> requests; defaults on when no upstream or routes are set.",
    )
    .meta({ env: "AUTH_PROXY_PATH_HOST" }),
  subdomain: z
    .boolean()
    .default(false)
    .describe("Route <databricks-host>.localhost requests for clients that accept only a host.")
    .meta({ env: "AUTH_PROXY_SUBDOMAIN" }),
  policy: HeaderPolicySchema.default("preserve").meta({ env: "AUTH_PROXY_POLICY" }),
  strip: StripSchema.default([]).meta({ env: "AUTH_PROXY_STRIP" }),
  allowLoopback: z
    .boolean()
    .default(true)
    .describe("Admit direct loopback peers without the bearer token.")
    .meta({ env: "AUTH_PROXY_ALLOW_LOOPBACK" }),
  verify: z
    .boolean()
    .default(false)
    .describe("Confirm each static upstream accepts its profile before listening.")
    .meta({ env: "AUTH_PROXY_VERIFY", short: false }),
  login: z
    .boolean()
    .default(false)
    .describe("Allow interactive Databricks login when a profile has no usable token.")
    .meta({ env: "AUTH_PROXY_LOGIN" }),
  bearerToken: trimmedTextSchema
    .describe("Bearer token required from clients on a non-loopback listener.")
    .optional()
    .meta({ env: "AUTH_PROXY_BEARER_TOKEN", flag: false, helpDefault: false }),
};

const requireBearerOffLoopback = <
  T extends { listen: { scheme: string; host?: string }; bearerToken?: string },
>(
  options: T,
) =>
  options.listen.scheme !== "tcp" ||
  isLoopbackHost(`http://${options.listen.host}`) ||
  Boolean(options.bearerToken);

export const DatabricksFetchOptionsSchema = z
  .object(AuthProxyShape)
  .strict()
  .refine(requireBearerOffLoopback, {
    message: "A bearer token is required when the proxy listens on a non-loopback address.",
    path: ["bearerToken"],
  })
  .describe("Auth-proxy runtime configuration.");

/** Runtime options with the path-host default derived from the upstream and routes. */
export const ResolvedDatabricksFetchOptionsSchema = DatabricksFetchOptionsSchema.transform(
  (options) => ({
    ...options,
    pathHost: options.pathHost ?? (!options.upstream && options.routes.length === 0),
  }),
).describe("Auth-proxy runtime configuration with every default applied.");

export const AuthProxyCliOptionsSchema = z
  .object({
    ...AuthProxyShape,
    config: z
      .string()
      .trim()
      .min(1)
      .optional()
      .describe("JSON file with routes, hosts, and any other option; flags override it.")
      .meta({ env: "AUTH_PROXY_CONFIG" }),
    bearerTokenFile: trimmedTextSchema
      .describe("File containing the listener bearer token; created when missing or empty.")
      .optional()
      .meta({ env: "AUTH_PROXY_BEARER_TOKEN_FILE", helpDefault: false }),
  })
  .describe("Auth-proxy command-line configuration.");

export type HeaderPolicy = z.infer<typeof HeaderPolicySchema>;
export type RouteMatch = z.output<typeof RouteMatchSchema>;
export type Route = z.output<typeof RouteSchema>;
export type HostOverride = z.output<typeof HostOverrideSchema>;
export type DatabricksFetchOptions = z.input<typeof DatabricksFetchOptionsSchema>;
/** Validated auth-proxy options with every default applied. */
export type ResolvedDatabricksFetchOptions = z.output<typeof ResolvedDatabricksFetchOptionsSchema>;
export type AuthProxyCliOptions = z.output<typeof AuthProxyCliOptionsSchema>;

/** Validate options and apply defaults, including the path-host default. */
export function resolveDatabricksFetchOptions(
  options: DatabricksFetchOptions = {},
): ResolvedDatabricksFetchOptions {
  return ResolvedDatabricksFetchOptionsSchema.parse(options);
}
