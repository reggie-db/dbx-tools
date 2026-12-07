/**
 * Databricks addresses: classify a URL as a workspace, account console, or
 * Databricks App, and build or read workspace object links.
 *
 * This module is the single owner of Databricks host patterns and workspace UI
 * paths. Parsing is pure: it never performs DNS or network calls. Hosts that
 * cannot be recognized from their name (custom domains, private DNS aliases)
 * return `undefined`; callers that know better declare them explicitly.
 *
 * @module
 */

import { z } from "zod";
import { logger as createLogger } from "./log.ts";
import { type UrlLike, urlBuilder } from "./net.ts";
import { CloudProvider } from "./options.ts";

const logger = createLogger("databricks-address");

/** Workspace domain for each cloud provider. */
const WORKSPACE_DOMAINS: Readonly<Record<CloudProvider, string>> = {
  [CloudProvider.Aws]: "cloud.databricks.com",
  [CloudProvider.Azure]: "azuredatabricks.net",
  [CloudProvider.Gcp]: "gcp.databricks.com",
};

const APPS_DOMAIN = "databricksapps.com";
const ACCOUNTS_LABEL = "accounts";
const APP_LABEL_RE = /^(.+)-(\d{6,})$/;
const AZURE_WORKSPACE_LABEL_RE = /^adb-(\d{6,})$/;
const NUMERIC_RE = /^\d+$/;
const WORKSPACE_ID_PARAM = "o";

export const DatabricksAddressKindSchema = z
  .enum(["workspace", "account", "app"])
  .describe("What a Databricks address points at.");

export const DatabricksTierSchema = z
  .enum(["prod", "staging", "dev"])
  .describe("Databricks deployment tier encoded in the host.");

export const WorkspaceObjectKindSchema = z
  .enum([
    "job",
    "pipeline",
    "warehouse",
    "cluster",
    "dashboard",
    "genie_space",
    "query",
    "alert",
    "experiment",
    "vector_search_endpoint",
    "instance_pool",
    "cluster_policy",
    "serving_endpoint",
    "app",
    "notebook",
    "catalog_object",
  ])
  .describe("Workspace UI object kinds with a known link shape.");

export const WorkspaceObjectSchema = z
  .object({
    kind: WorkspaceObjectKindSchema,
    id: z
      .string()
      .trim()
      .min(1)
      .describe(
        "Object id or name. Named kinds (app, serving_endpoint) take the name; catalog_object takes a dotted Unity Catalog name.",
      ),
    conversationId: z
      .string()
      .trim()
      .min(1)
      .optional()
      .describe("Conversation within a Genie space; omitted for other workspace objects."),
  })
  .refine((object) => object.conversationId === undefined || object.kind === "genie_space", {
    message: "Only Genie spaces contain conversations.",
    path: ["conversationId"],
  })
  .describe("A workspace object addressed by kind and identifier.");

const AddressBaseShape = {
  origin: z.string().describe("HTTPS origin of the host, without a trailing slash."),
  host: z.string().describe("Lowercase hostname."),
  tier: DatabricksTierSchema,
};

export const DatabricksAddressSchema = z
  .discriminatedUnion("kind", [
    z
      .object({
        kind: z.literal("workspace"),
        ...AddressBaseShape,
        cloud: z.enum(CloudProvider).describe("Cloud provider named by the workspace domain."),
        workspaceId: z
          .string()
          .optional()
          .describe("Numeric workspace id from the host or the `o` query parameter."),
        shard: z.string().optional().describe("Numeric shard label from the host, when present."),
        object: WorkspaceObjectSchema.optional().describe("Workspace object named by the path."),
      })
      .describe("A workspace host."),
    z
      .object({
        kind: z.literal("account"),
        ...AddressBaseShape,
        cloud: z.enum(CloudProvider).describe("Cloud provider named by the account domain."),
      })
      .describe("An account console host."),
    z
      .object({
        kind: z.literal("app"),
        ...AddressBaseShape,
        cloud: z
          .enum(CloudProvider)
          .optional()
          .describe("Cloud provider label from the app host, when recognized."),
        appName: z.string().optional().describe("App name from the first host label."),
        workspaceId: z.string().optional().describe("Workspace id from the first host label."),
        shard: z.string().optional().describe("Numeric shard label from the host, when present."),
      })
      .describe("A Databricks App host."),
  ])
  .describe("A classified Databricks host and the optional workspace object its path names.");

export type DatabricksAddressKind = z.infer<typeof DatabricksAddressKindSchema>;
export type DatabricksTier = z.infer<typeof DatabricksTierSchema>;
export type WorkspaceObjectKind = z.infer<typeof WorkspaceObjectKindSchema>;
export type WorkspaceObject = z.infer<typeof WorkspaceObjectSchema>;
export type DatabricksAddress = z.infer<typeof DatabricksAddressSchema>;
/** A parsed workspace address. */
export type WorkspaceAddress = Extract<DatabricksAddress, { kind: "workspace" }>;
/** A parsed Databricks App address. */
export type AppAddress = Extract<DatabricksAddress, { kind: "app" }>;

/** Options for {@link workspaceObjectUrl}. */
export interface WorkspaceObjectUrlOptions {
  /** Append `?o=<workspaceId>` when the target carries a workspace id. Defaults to false. */
  readonly includeWorkspaceId?: boolean;
}

/** Path segments for each object kind whose link is `/<prefix...>/<id>`. */
const PREFIXED_OBJECT_PATHS: Readonly<Partial<Record<WorkspaceObjectKind, readonly string[]>>> = {
  job: ["jobs"],
  pipeline: ["pipelines"],
  warehouse: ["sql", "warehouses"],
  cluster: ["compute", "clusters"],
  dashboard: ["sql", "dashboardsv3"],
  genie_space: ["genie", "rooms"],
  query: ["sql", "editor"],
  alert: ["sql", "alerts"],
  experiment: ["ml", "experiments"],
  vector_search_endpoint: ["search", "endpoints"],
  instance_pool: ["compute", "pools"],
  cluster_policy: ["compute", "policies"],
  serving_endpoint: ["ml", "endpoints"],
};

/** Workspace domain for a cloud provider. */
export function databricksDomain(cloud: CloudProvider): string {
  return WORKSPACE_DOMAINS[cloud];
}

/**
 * Classify a URL or bare host as a Databricks workspace, account console, or
 * app. Returns `undefined` for plain HTTP, unparseable input, and hosts whose
 * name does not follow a Databricks pattern.
 *
 * @example
 * parseDatabricksAddress("https://lens-iq-7474652124440999.aws.databricksapps.com/");
 * // { kind: "app", appName: "lens-iq", workspaceId: "7474652124440999", cloud: "aws", ... }
 */
export function parseDatabricksAddress(input: UrlLike): DatabricksAddress | undefined {
  const url = urlBuilder(input);
  const address = url ? parseUrl(url) : undefined;
  logger.debug("parsed Databricks address", {
    input: url ? `${url.protocol}//${url.host}${url.pathname}` : String(input),
    ...(address ? addressSummary(address) : { kind: "none" }),
  });
  return address;
}

function parseUrl(url: URL): DatabricksAddress | undefined {
  if (url.protocol !== "https:" || url.port) return undefined;
  const host = url.hostname.toLowerCase();
  const origin = `https://${host}`;
  if (host.endsWith(`.${APPS_DOMAIN}`)) {
    return parseAppHost(host.slice(0, -(APPS_DOMAIN.length + 1)).split("."), host, origin);
  }
  for (const cloud of [CloudProvider.Gcp, CloudProvider.Azure, CloudProvider.Aws]) {
    const domain = WORKSPACE_DOMAINS[cloud];
    if (!host.endsWith(`.${domain}`)) continue;
    return parseWorkspaceHost(
      cloud,
      host.slice(0, -(domain.length + 1)).split("."),
      host,
      origin,
      url,
    );
  }
  return undefined;
}

/** Secret-free, flat fields of an address for logs. */
function addressSummary(address: DatabricksAddress): Record<string, string | undefined> {
  return {
    kind: address.kind,
    host: address.host,
    cloud: address.cloud,
    tier: address.tier,
    workspaceId: address.kind === "account" ? undefined : address.workspaceId,
    appName: address.kind === "app" ? address.appName : undefined,
    object:
      address.kind === "workspace" && address.object
        ? `${address.object.kind}:${address.object.id}`
        : undefined,
  };
}

/** Whether the input is an HTTPS Databricks App host on any cloud or tier. */
export function isDatabricksAppAddress(input: UrlLike): boolean {
  return parseDatabricksAddress(input)?.kind === "app";
}

/**
 * Build the workspace UI link for an object, or `undefined` when the kind has
 * no link shape, the identifier is empty, or the target is not a workspace.
 *
 * `target` may be a parsed address or any URL or host. A host that is not a
 * recognized Databricks workspace (a private link or custom name) is used as
 * given.
 *
 * @example
 * workspaceObjectUrl("adb-2548836972759138.18.azuredatabricks.net", { kind: "job", id: "123" });
 * // "https://adb-2548836972759138.18.azuredatabricks.net/jobs/123"
 */
export function workspaceObjectUrl(
  target: DatabricksAddress | UrlLike,
  object: WorkspaceObject,
  options: WorkspaceObjectUrlOptions = {},
): string | undefined {
  const base = workspaceBase(target);
  const id = object.id.trim();
  if (!base || !id) return undefined;
  const spacePath = objectPath(object.kind, id);
  const conversationId = object.conversationId?.trim();
  if (object.conversationId !== undefined && (!conversationId || object.kind !== "genie_space")) {
    return undefined;
  }
  const path =
    spacePath && conversationId
      ? `${spacePath}/chats/${encodeURIComponent(conversationId)}`
      : spacePath;
  if (path === undefined) {
    logger.debug("no workspace link shape for object kind", { kind: object.kind });
    return undefined;
  }
  const query =
    options.includeWorkspaceId && base.workspaceId
      ? `?${WORKSPACE_ID_PARAM}=${encodeURIComponent(base.workspaceId)}`
      : "";
  const url = path.startsWith("#")
    ? `${base.origin}/${query}${path}`
    : `${base.origin}${path}${query}`;
  logger.debug("built workspace object link", { kind: object.kind, url });
  return url;
}

function parseWorkspaceHost(
  cloud: CloudProvider,
  labels: string[],
  host: string,
  origin: string,
  url: URL,
): DatabricksAddress | undefined {
  const { tier, rest } = takeTier(labels);
  if (rest.length === 1 && rest[0] === ACCOUNTS_LABEL) {
    return { kind: "account", origin, host, tier, cloud };
  }
  const [first, shard, ...extra] = rest;
  if (!first || extra.length > 0 || (shard !== undefined && !NUMERIC_RE.test(shard))) {
    return undefined;
  }
  let workspaceId: string | undefined;
  if (cloud === CloudProvider.Azure) workspaceId = AZURE_WORKSPACE_LABEL_RE.exec(first)?.[1];
  else if (cloud === CloudProvider.Gcp && NUMERIC_RE.test(first)) workspaceId = first;
  const queryId = url.searchParams.get(WORKSPACE_ID_PARAM)?.trim();
  if (!workspaceId && queryId && NUMERIC_RE.test(queryId)) workspaceId = queryId;
  const object = parseObjectPath(url);
  return {
    kind: "workspace",
    origin,
    host,
    tier,
    cloud,
    ...(workspaceId ? { workspaceId } : {}),
    ...(shard ? { shard } : {}),
    ...(object ? { object } : {}),
  };
}

function parseAppHost(labels: string[], host: string, origin: string): DatabricksAddress {
  const unrecognized: DatabricksAddress = { kind: "app", origin, host, tier: "prod" };
  const [first, ...suffix] = labels;
  const cloud = cloudLabel(suffix.at(-1));
  if (!first || !cloud) return unrecognized;
  const { tier, rest } = takeTier(suffix.slice(0, -1));
  const [shard, ...extra] = rest;
  if (extra.length > 0 || (shard !== undefined && !NUMERIC_RE.test(shard))) return unrecognized;
  const match = APP_LABEL_RE.exec(first);
  return {
    kind: "app",
    origin,
    host,
    tier,
    cloud,
    ...(match ? { appName: match[1], workspaceId: match[2] } : {}),
    ...(shard ? { shard } : {}),
  };
}

function takeTier(labels: string[]): { tier: DatabricksTier; rest: string[] } {
  const last = labels.at(-1);
  if (last === "staging" || last === "dev") return { tier: last, rest: labels.slice(0, -1) };
  return { tier: "prod", rest: labels };
}

function cloudLabel(label: string | undefined): CloudProvider | undefined {
  return Object.values(CloudProvider).find((cloud) => cloud === label);
}

function workspaceBase(
  target: DatabricksAddress | UrlLike,
): { origin: string; workspaceId?: string } | undefined {
  if (isAddress(target)) {
    return target.kind === "workspace"
      ? {
          origin: target.origin,
          ...(target.workspaceId ? { workspaceId: target.workspaceId } : {}),
        }
      : undefined;
  }
  const address = parseDatabricksAddress(target);
  if (address) return workspaceBase(address);
  const url = urlBuilder(target);
  if (!url || (url.protocol !== "https:" && url.protocol !== "http:")) return undefined;
  return { origin: url.origin };
}

function isAddress(value: DatabricksAddress | UrlLike): value is DatabricksAddress {
  return typeof value === "object" && value !== null && !(value instanceof URL) && "kind" in value;
}

function objectPath(kind: WorkspaceObjectKind, id: string): string | undefined {
  const prefix = PREFIXED_OBJECT_PATHS[kind];
  if (prefix) return `/${[...prefix, encodeURIComponent(id)].join("/")}`;
  switch (kind) {
    case "app":
      return `/apps-v2/app/${encodeURIComponent(id)}/overview`;
    case "notebook":
      return `#notebook/${encodeURIComponent(id)}`;
    case "catalog_object": {
      const parts = id.split(".").filter(Boolean);
      if (parts.length === 0 || parts.length > 3) return undefined;
      return `/explore/data/${parts.map(encodeURIComponent).join("/")}`;
    }
    default:
      return undefined;
  }
}

function parseObjectPath(url: URL): WorkspaceObject | undefined {
  const notebook = /^#notebook\/([^/?#]+)/.exec(url.hash)?.[1];
  if (notebook) return { kind: "notebook", id: decode(notebook) };
  const segments = url.pathname.split("/").filter(Boolean);
  for (const [kind, prefix] of Object.entries(PREFIXED_OBJECT_PATHS)) {
    if (!prefix || segments.length < prefix.length + 1) continue;
    if (!prefix.every((segment, index) => segments[index] === segment)) continue;
    const id = segments[prefix.length];
    if (id) {
      return {
        kind: kind as WorkspaceObjectKind,
        id: decode(id),
        ...(kind === "genie_space" &&
        segments[prefix.length + 1] === "chats" &&
        segments[prefix.length + 2]
          ? { conversationId: decode(segments[prefix.length + 2]!) }
          : {}),
      };
    }
  }
  if (segments[0] === "apps-v2" && segments[1] === "app" && segments[2]) {
    return { kind: "app", id: decode(segments[2]) };
  }
  if (segments[0] === "apps" && segments[1]) return { kind: "app", id: decode(segments[1]) };
  if (segments[0] === "explore" && segments[1] === "data") {
    const parts = segments.slice(2, 5).map(decode);
    if (parts.length > 0) return { kind: "catalog_object", id: parts.join(".") };
  }
  return undefined;
}

function decode(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}
