/**
 * Unified Responses request-boundary validation.
 *
 * @module
 */

import { ModelFamily, modelFamily } from "@dbx-tools/model";
import { isRecord, toUniqueSlug } from "@dbx-tools/shared-core";

const TOP_LEVEL_SCHEMA_UNIONS = ["allOf", "anyOf", "oneOf"] as const;
const MAX_REPLAY_NAME = 64;
const REPLAY_HASH_LENGTH = 7;

/** Parsed native request after destination and model validation. */
export interface ValidatedResponsesRequest {
  readonly request: Request;
  readonly body: Readonly<Record<string, unknown>>;
}

/**
 * Validate the native OpenCode request and adapt replay items and tool schemas
 * for Unified Responses. Preserve the original request when no changes are needed.
 */
export async function validateResponsesRequest(
  request: Request,
  baseUrl: string,
  modelService: string,
): Promise<ValidatedResponsesRequest> {
  const expected = new URL("responses", `${baseUrl.replace(/\/$/, "")}/`);
  const actual = new URL(request.url);
  if (request.method !== "POST" || actual.href !== expected.href) {
    throw new Error("Databricks inference must POST to the configured Unified Responses endpoint.");
  }
  const body: unknown = await request.clone().json();
  if (!isRecord(body) || body.model !== modelService) {
    throw new Error("Databricks outbound model does not match its resolved model-service alias.");
  }
  const normalizedBody = normalizeResponsesToolSchemas(normalizeReplay(body, modelService));
  if (normalizedBody === body) return { request, body };
  const headers = new Headers(request.headers);
  headers.delete("content-length");
  headers.delete("content-encoding");
  return {
    request: new Request(request, {
      body: JSON.stringify(normalizedBody),
      headers,
    }),
    body: normalizedBody,
  };
}

function normalizeReplay(
  body: Readonly<Record<string, unknown>>,
  modelService: string,
): Readonly<Record<string, unknown>> {
  if (!Array.isArray(body.input)) return body;
  const claude = modelFamily(modelService) === ModelFamily.Claude;
  let changed = false;
  const input: unknown[] = [];
  for (const item of body.input) {
    if (isRecord(item)) {
      // The host rebuilds the prompt and tool list. Claude binds opaque thinking
      // to that exact prefix, which cannot be established from a replay item.
      if (claude && item.type === "reasoning" && typeof item.encrypted_content === "string") {
        changed = true;
        continue;
      }
      // The gateway accepts longer tool declarations but not historical calls.
      // Only the call_id links the result. Never rename a callable tool.
      if (
        item.type === "function_call" &&
        typeof item.name === "string" &&
        (item.name.length === 0 || item.name.length > MAX_REPLAY_NAME)
      ) {
        const name = toUniqueSlug(item.name, {
          slugMaxLength: MAX_REPLAY_NAME - REPLAY_HASH_LENGTH - 1,
          hashLength: REPLAY_HASH_LENGTH,
          fallbackPrefix: "tool",
        });
        input.push({ ...item, name });
        changed = true;
        continue;
      }
    }
    input.push(item);
  }
  return changed ? { ...body, input } : body;
}

function normalizeResponsesToolSchemas(
  body: Readonly<Record<string, unknown>>,
): Readonly<Record<string, unknown>> {
  if (!Array.isArray(body.tools)) return body;
  let changed = false;
  const tools = body.tools.map((entry) => {
    if (!isRecord(entry)) return entry;
    let next = entry as Readonly<Record<string, unknown>>;
    const parameters = normalizeTopLevelToolSchema(entry.parameters);
    if (parameters !== entry.parameters) {
      next = { ...next, parameters };
      changed = true;
    }
    if (isRecord(entry.function)) {
      const parameters = normalizeTopLevelToolSchema(entry.function.parameters);
      if (parameters !== entry.function.parameters) {
        next = {
          ...next,
          function: { ...entry.function, parameters },
        };
        changed = true;
      }
    }
    const inputSchema = normalizeTopLevelToolSchema(next.input_schema);
    if (inputSchema !== next.input_schema) {
      next = { ...next, input_schema: inputSchema };
      changed = true;
    }
    return next;
  });
  return changed ? { ...body, tools } : body;
}

function normalizeTopLevelToolSchema(schema: unknown): unknown {
  if (!isRecord(schema)) return schema;
  for (const key of TOP_LEVEL_SCHEMA_UNIONS) {
    const branches = schema[key];
    if (!Array.isArray(branches) || branches.length === 0) continue;
    const normalized = normalizeObjectSchemaComposition(schema, key, branches);
    if (normalized) return normalizeTopLevelToolSchema(normalized);
  }
  return schema;
}

function normalizeObjectSchemaComposition(
  schema: Readonly<Record<string, unknown>>,
  key: (typeof TOP_LEVEL_SCHEMA_UNIONS)[number],
  branches: readonly unknown[],
): Readonly<Record<string, unknown>> | undefined {
  const normalizedBranches = branches.map((branch) => normalizeTopLevelToolSchema(branch));
  const objectBranches = normalizedBranches.map(asObjectBranch);
  if (objectBranches.some((branch) => branch === undefined)) return undefined;
  const resolvedBranches = objectBranches as Array<{
    readonly properties: Readonly<Record<string, unknown>>;
    readonly required: readonly string[];
    readonly additionalProperties: unknown;
  }>;
  const mergedProperties: Record<string, unknown> = isRecord(schema.properties)
    ? { ...schema.properties }
    : {};
  const names = new Set(resolvedBranches.flatMap((branch) => Object.keys(branch.properties)));
  for (const name of names) {
    const values = resolvedBranches
      .filter((branch) => name in branch.properties)
      .map((branch) => branch.properties[name]);
    const distinct = [...new Map(values.map((value) => [JSON.stringify(value), value])).values()];
    const value =
      distinct.length === 1 ? distinct[0] : { [key === "allOf" ? "allOf" : "anyOf"]: distinct };
    mergedProperties[name] =
      name in mergedProperties ? { allOf: [mergedProperties[name], value] } : value;
  }
  const rootRequired = arrayStrings(schema.required);
  const required =
    key === "allOf"
      ? uniqueStrings([...rootRequired, ...resolvedBranches.flatMap((branch) => branch.required)])
      : uniqueStrings([
          ...rootRequired,
          ...intersectRequired(resolvedBranches.map((branch) => branch.required)),
        ]);
  const normalized: Record<string, unknown> = { ...schema, type: "object" };
  delete normalized[key];
  if (Object.keys(mergedProperties).length > 0) normalized.properties = mergedProperties;
  else delete normalized.properties;
  if (required.length > 0) normalized.required = required;
  else delete normalized.required;
  if (resolvedBranches.every((branch) => branch.additionalProperties === false)) {
    normalized.additionalProperties = false;
  }
  return normalized;
}

function asObjectBranch(schema: unknown):
  | {
      readonly properties: Readonly<Record<string, unknown>>;
      readonly required: readonly string[];
      readonly additionalProperties: unknown;
    }
  | undefined {
  if (!isRecord(schema)) return undefined;
  if (schema.type !== undefined && schema.type !== "object") return undefined;
  if (
    schema.type !== "object" &&
    !isRecord(schema.properties) &&
    schema.additionalProperties === undefined
  ) {
    return undefined;
  }
  if (TOP_LEVEL_SCHEMA_UNIONS.some((key) => key in schema)) return undefined;
  return {
    properties: isRecord(schema.properties) ? schema.properties : {},
    required: arrayStrings(schema.required),
    additionalProperties: schema.additionalProperties,
  };
}

function arrayStrings(value: unknown): readonly string[] {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === "string")
    : [];
}

function intersectRequired(groups: readonly (readonly string[])[]): string[] {
  if (groups.length === 0) return [];
  return [...new Set(groups[0])].filter((name) => groups.every((group) => group.includes(name)));
}

function uniqueStrings(values: readonly string[]): string[] {
  return [...new Set(values)];
}
