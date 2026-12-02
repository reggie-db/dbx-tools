/** Deduplicate values while preserving first-seen order. */
export function unique<T>(values: readonly T[]): T[] {
  return [...new Set(values)];
}
