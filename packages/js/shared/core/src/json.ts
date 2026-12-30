/**
 * Browser-safe JSON helpers for the parse-untrusted-text case.
 *
 * `JSON.parse` throws on malformed input and returns `any`, so almost every
 * caller in this repo wrapped it in the same try/catch and then re-narrowed the
 * result by hand. {@link parse} collapses the try/catch (a bad document yields
 * the fallback instead of throwing) and {@link parseRecord} adds the narrowing
 * that untrusted JSON almost always needs before it can be indexed.
 *
 * Use these when the document comes from OUTSIDE the process - a request body,
 * an env var, a config file, a subprocess's stdout, a third-party API. Keep
 * bare `JSON.parse` where a throw is the correct outcome (an internally
 * produced document that must be well-formed).
 *
 * These deliberately do NOT validate shape beyond "is it a record". Reach for
 * a zod schema when the payload has a contract; these only get you from `string`
 * to a safely typed starting point.
 *
 * This is the repository-wide owner for non-throwing JSON parsing. Reuse these
 * helpers instead of repeating local `try { JSON.parse(...) }` wrappers.
 *
 * @module
 */

import { isRecord } from "./object.ts";

/**
 * Parse JSON text, returning `fallback` (default `undefined`) instead of
 * throwing when `text` is absent or malformed.
 *
 * The return type is caller-asserted, exactly like `JSON.parse` - this only
 * removes the try/catch, it does not validate. Prefer {@link parseRecord} or a
 * schema when the result is indexed.
 *
 * @example
 * const config = json.parse<Config>(await readFile(path, "utf8"));
 * const tags = json.parse(process.env.TAGS, []);
 */
export function parse<T = unknown>(text: unknown, fallback: T): T;
export function parse<T = unknown>(text: unknown): T | undefined;
export function parse<T = unknown>(text: unknown, fallback?: T): T | undefined {
  if (typeof text !== "string" || text.trim().length === 0) return fallback;
  try {
    return JSON.parse(text) as T;
  } catch {
    return fallback;
  }
}

/**
 * Parse JSON text that is expected to be an object, returning `undefined` when
 * it is absent, malformed, or parses to a non-record (an array, a bare string,
 * `null`, ...).
 *
 * This is the common case for manifests, env-var config blobs, and untyped API
 * payloads: {@link parse} followed by {@link isRecord}, so the result can be
 * indexed without an `as Record<string, unknown>` cast.
 *
 * @example
 * const manifest = json.parseRecord(await readFile("package.json", "utf8")) ?? {};
 * const name = manifest.name;
 */
export function parseRecord(text: unknown): Record<string, unknown> | undefined {
  const parsed = parse(text);
  return isRecord(parsed) ? parsed : undefined;
}

/**
 * Parse a complete JSON object or array, unwrapping repeated JSON string
 * encoding. Returns `undefined` for anything else: plain text, scalar JSON such
 * as `true` or `42`, and malformed or truncated JSON, which is never repaired.
 *
 * @example
 * parseNestedJsonText('"{\\"a\\":1}"'); // { a: 1 }
 * parseNestedJsonText("42");           // undefined
 */
export function parseNestedJsonText(
  value: unknown,
): Record<string, unknown> | unknown[] | undefined {
  let candidate = value;
  while (typeof candidate === "string") {
    const trimmed = candidate.trim();
    if (!/^[{["]/.test(trimmed)) return undefined;
    candidate = parse(trimmed);
    if (Array.isArray(candidate) || isRecord(candidate)) return candidate;
  }
  return undefined;
}

/**
 * Best effort: replace every string that holds a complete JSON object or array,
 * at any depth, with its parsed value, and walk the parsed value again so JSON
 * encoded inside JSON is expanded too. Other strings, including scalar JSON,
 * stay as authored. Returns new arrays and objects; the input is not changed.
 * A cyclic reference is returned as is rather than followed.
 *
 * Use it to display payloads that carry JSON as text. The result no longer
 * matches a schema that expects those values as strings.
 *
 * @example
 * parseNestedJson({ a: '{"b":"[1,2]"}', c: "42" }); // { a: { b: [1, 2] }, c: "42" }
 */
export function parseNestedJson(value: unknown): unknown {
  const active = new Set<object>();
  const walk = (current: unknown): unknown => {
    if (typeof current === "string") {
      const parsed = parseNestedJsonText(current);
      return parsed === undefined ? current : walk(parsed);
    }
    if (typeof current !== "object" || current === null || active.has(current)) return current;
    active.add(current);
    try {
      return Array.isArray(current)
        ? current.map(walk)
        : Object.fromEntries(Object.entries(current).map(([key, nested]) => [key, walk(nested)]));
    } finally {
      active.delete(current);
    }
  };
  return walk(value);
}

/** Limits for {@link boundedPayload}. */
export interface BoundedPayloadLimits {
  /** Objects, arrays and leaf values kept in total. */
  items: number;
  /** Characters kept in total. */
  characters: number;
  /** Characters kept of one string. */
  stringLength: number;
}

const BOUNDED_PAYLOAD_LIMITS: BoundedPayloadLimits = {
  items: 100,
  characters: 16_000,
  stringLength: 8_000,
};

/** Copy a value of unknown size into a small preview, marking whatever was left out. */
export function boundedPayload(
  value: unknown,
  limits: Partial<BoundedPayloadLimits> = {},
): { value: unknown; truncated: boolean } {
  const budget = { ...BOUNDED_PAYLOAD_LIMITS, ...limits };
  const seen = new WeakSet<object>();
  const visit = (current: unknown): { value: unknown; truncated: boolean } => {
    if (budget.items <= 0) return { value: "[Preview truncated]", truncated: true };
    budget.items -= 1;
    if (typeof current === "string") {
      const length = Math.min(budget.characters, budget.stringLength);
      budget.characters -= Math.min(length, current.length);
      return current.length > length
        ? { value: `${current.slice(0, length)}\n\n[Preview truncated]`, truncated: true }
        : { value: current, truncated: false };
    }
    if (current === null || typeof current !== "object") {
      return { value: current, truncated: false };
    }
    if (seen.has(current)) return { value: "[Repeated reference]", truncated: true };
    seen.add(current);
    let truncated = false;
    if (Array.isArray(current)) {
      const result: unknown[] = [];
      for (const item of current) {
        if (budget.items <= 0) break;
        const bounded = visit(item);
        result.push(bounded.value);
        truncated ||= bounded.truncated;
      }
      if (result.length < current.length) {
        result.push(`[${current.length - result.length} more items]`);
        truncated = true;
      }
      return { value: result, truncated };
    }
    const result: Record<string, unknown> = Object.create(null);
    for (const key in current) {
      if (!Object.prototype.hasOwnProperty.call(current, key)) continue;
      if (budget.items <= 0) {
        truncated = true;
        break;
      }
      const bounded = visit((current as Record<string, unknown>)[key]);
      result[key.slice(0, 120)] = bounded.value;
      truncated ||= key.length > 120 || bounded.truncated;
    }
    if (truncated) result.__preview = "Additional fields or nested values may be omitted";
    return { value: result, truncated };
  };
  return visit(value);
}
