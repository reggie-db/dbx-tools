/**
 * Browser-safe naming rules shared by every gateway virtual model.
 *
 * @module
 */

/** Provider namespaces a client may prefix to a gateway virtual model name. */
export const VIRTUAL_MODEL_NAMESPACES = ["dbx", "databricks"] as const;

const NAMESPACE_PATTERN = new RegExp(`^(?:${VIRTUAL_MODEL_NAMESPACES.join("|")})/`, "i");

/** Normalize a requested model to its unqualified, lowercase virtual name. */
export function virtualModelName(value: string | undefined): string | undefined {
  const name = value?.trim().replace(NAMESPACE_PATTERN, "").toLowerCase();
  return name || undefined;
}

/** Accepted spellings of a virtual name; names with a foreign provider keep it. */
export function virtualModelAliases(name: string): string[] {
  const unqualified = name.trim().replace(NAMESPACE_PATTERN, "");
  return unqualified.includes("/")
    ? [name]
    : [
        ...new Set([
          name,
          unqualified,
          ...VIRTUAL_MODEL_NAMESPACES.map((namespace) => `${namespace}/${unqualified}`),
        ]),
      ];
}
