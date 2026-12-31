/**
 * Tool input schemas in the form every provider accepts.
 *
 * @module
 */

import { record, records, stringValue } from "./_wire.ts";

/**
 * A tool schema whose root is a plain object. Anthropic rejects `oneOf`,
 * `anyOf` or `allOf` at the root of a tool's input schema, so their object
 * branches are merged: properties are combined (string `enum` values joined),
 * and a field stays required only when every branch, or any `allOf` branch,
 * requires it. The tool still validates the arguments it receives. A schema
 * without a root combinator is returned as is.
 */
export function objectRootSchema(schema: Record<string, unknown>): Record<string, unknown> {
  const combinator = (["oneOf", "anyOf", "allOf"] as const).find((key) =>
    Array.isArray(schema[key]),
  );
  if (!combinator) return schema;
  const defs = { ...record(schema.$defs), ...record(schema.definitions) };
  const branches = records(schema[combinator]).map((branch) => {
    const ref = stringValue(branch.$ref)?.replace(/^#\/(?:\$defs|definitions)\//, "");
    return ref ? record(defs[ref]) : branch;
  });
  const properties: Record<string, unknown> = { ...record(schema.properties) };
  for (const branch of branches) {
    for (const [key, value] of Object.entries(record(branch.properties))) {
      const existing = record(properties[key]);
      const incoming = record(value);
      properties[key] =
        Array.isArray(existing.enum) && Array.isArray(incoming.enum)
          ? { ...existing, enum: [...new Set([...existing.enum, ...incoming.enum])] }
          : (properties[key] ?? value);
    }
  }
  const requiredSets = branches.map(
    (branch) => new Set(Array.isArray(branch.required) ? branch.required : []),
  );
  const required = [
    ...new Set([
      ...(Array.isArray(schema.required) ? schema.required : []),
      ...(combinator === "allOf"
        ? requiredSets.flatMap((set) => [...set])
        : [...(requiredSets[0] ?? [])].filter((key) => requiredSets.every((set) => set.has(key)))),
    ]),
  ];
  const { oneOf: _oneOf, anyOf: _anyOf, allOf: _allOf, ...rest } = schema;
  return {
    ...rest,
    type: "object",
    properties,
    ...(required.length > 0 ? { required } : {}),
  };
}
