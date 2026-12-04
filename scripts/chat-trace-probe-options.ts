/** Parse and merge repeatable request-context JSON objects in command-line order. */
export function parseRequestContext(
  values: readonly string[],
): Record<string, unknown> | undefined {
  if (values.length === 0) return undefined;
  let merged: Record<string, unknown> = {};
  for (const value of values) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(value);
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error);
      throw new Error(`--request-context must be valid JSON: ${detail}`, { cause: error });
    }
    if (parsed === null || Array.isArray(parsed) || typeof parsed !== "object") {
      throw new Error(`--request-context must be a JSON object: ${value}`);
    }
    merged = { ...merged, ...(parsed as Record<string, unknown>) };
  }
  return merged;
}
