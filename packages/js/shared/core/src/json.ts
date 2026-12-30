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

import { isRecord, type SerializableValue } from "./object.ts";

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

/** The JSON type of a {@link SerializableValue}. */
export type SerializableValueType = "object" | "array" | "string" | "number" | "boolean" | "null";

/**
 * What {@link toSerializable} does with a value JSON cannot carry: a cyclic
 * back-reference, a `bigint`, a function, a symbol, or a `toJSON()` or property
 * getter that throws.
 *
 * - `"drop"`: leave it out, as `JSON.stringify` leaves out functions. It is
 *   omitted from an object, `null` in an array, and `undefined` at the top level.
 * - `"throw"`: throw an {@link UnserializableValueError} naming its path.
 *
 * Neither applies to what JSON itself defines: an `undefined` property is always
 * omitted, `NaN` and `Infinity` always become `null`.
 */
export type UnserializableStrategy = "drop" | "throw";

/** Options for {@link toSerializable}. */
export interface ToSerializableOptions {
  /**
   * JSON types to parse out of strings. A string at any depth whose JSON text
   * decodes to one of these types is replaced by the decoded value, and a decoded
   * object or array is walked again. Repeated string encoding is unwrapped.
   * Omitted or empty: strings stay as authored.
   *
   * Scalar types change meaning: `"1.10"` becomes `1.1`, a large integer loses
   * precision, and text such as `"true"` or `"null"` changes type. Prefer
   * `["object", "array"]` unless the caller wants that.
   */
  readonly parseNested?: readonly SerializableValueType[];
  /** Handling of values JSON cannot carry. Defaults to `"drop"`, which never throws. */
  readonly unserializable?: UnserializableStrategy;
}

/** A value {@link toSerializable} could not convert, with `"throw"` handling. */
export class UnserializableValueError extends TypeError {
  constructor(
    message: string,
    /** Location of the value, such as `$.items[2].owner`. */
    readonly path: string,
    options?: { readonly cause?: unknown },
  ) {
    super(`${message} at ${path}`, options);
    this.name = "UnserializableValueError";
  }
}

/**
 * Convert `value` to the {@link SerializableValue} that a JSON round trip
 * produces, as `JSON.parse(JSON.stringify(value))` would, in one pass.
 *
 * `JSON.stringify` rules apply: `NaN` and `Infinity` become `null`; an
 * `undefined` property is omitted and an `undefined` array element becomes
 * `null`; a value with `toJSON()`, such as a `Date`, is replaced by its result;
 * boxed primitives are unwrapped; other class instances keep only their own
 * enumerable properties, so a `Map` becomes `{}`. Values JSON cannot carry
 * follow `unserializable`: by default they are dropped and nothing throws, so a
 * cyclic reference is left out and the rest is kept. The result is a new
 * structure; the input is never changed. The walk visits each value once and
 * never serializes text.
 *
 * With `parseNested`, strings that hold JSON of the listed types are first
 * replaced by their decoded values, at any depth.
 *
 * @example
 * toSerializable({ a: 1, b: undefined, c: [undefined, Number.NaN] }); // { a: 1, c: [null, null] }
 * toSerializable(new Date(0));                                 // "1970-01-01T00:00:00.000Z"
 * toSerializable({ a: '{"b":"[1]"}' }, { parseNested: ["object", "array"] });
 * // { a: { b: [1] } }
 * toSerializable({ n: "42" }, { parseNested: ["number"] });    // { n: 42 }
 * toSerializable({ run: () => 1, n: 1 });                      // { n: 1 }
 * toSerializable({ run: () => 1 }, { unserializable: "throw" }); // throws at $.run
 */
export function toSerializable(
  value: unknown,
  options: ToSerializableOptions = {},
): SerializableValue | undefined {
  const result = new JsonWalk(
    new Set(options.parseNested ?? []),
    options.unserializable ?? "drop",
  ).convert(value, "");
  return result === OMITTED ? undefined : result;
}

function serializableType(value: unknown): SerializableValueType | undefined {
  if (value === null) return "null";
  if (Array.isArray(value)) return "array";
  switch (typeof value) {
    case "object":
      return "object";
    case "string":
      return "string";
    case "number":
      return "number";
    case "boolean":
      return "boolean";
    default:
      return undefined;
  }
}

const UNPARSED = Symbol("unparsed");

/** Decode JSON text to a value of an accepted type, unwrapping string encoding. */
function decodeJsonText(text: string, types: ReadonlySet<SerializableValueType>): unknown {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return UNPARSED;
  }
  if (typeof parsed === "string") {
    const inner = decodeJsonText(parsed, types);
    if (inner !== UNPARSED) return inner;
    return types.has("string") ? parsed : UNPARSED;
  }
  const type = serializableType(parsed);
  return type && types.has(type) ? parsed : UNPARSED;
}

/** A value left out of the result: omitted from an object, `null` in an array. */
const OMITTED = Symbol("omitted");

/** One {@link toSerializable} conversion: the JSON.stringify rules in a single pass. */
class JsonWalk {
  /** Objects on the current path, for cycle detection. */
  private readonly active = new Set<object>();
  /** Keys from the root to the current value; joined only to report an error. */
  private readonly keys: string[] = [];

  constructor(
    private readonly types: ReadonlySet<SerializableValueType>,
    private readonly strategy: UnserializableStrategy,
  ) {}

  /** Convert one value; `key` is passed to `toJSON()` as `JSON.stringify` does. */
  convert(value: unknown, key: string): SerializableValue | typeof OMITTED {
    if (typeof value === "object" && value !== null) {
      const toJSON = (value as { toJSON?: unknown }).toJSON;
      if (typeof toJSON === "function") {
        try {
          value = toJSON.call(value, key);
        } catch (error) {
          return this.unserializable("toJSON() threw", error);
        }
      }
    }
    if (value instanceof Number || value instanceof String || value instanceof Boolean) {
      value = value.valueOf();
    }
    switch (typeof value) {
      case "string": {
        if (this.types.size === 0 || !value.trim()) return value;
        const decoded = decodeJsonText(value.trim(), this.types);
        return decoded === UNPARSED ? value : this.convert(decoded, key);
      }
      case "number":
        return Number.isFinite(value) ? (value === 0 ? 0 : value) : null;
      case "boolean":
        return value;
      case "undefined":
        return OMITTED;
      case "bigint":
        return this.unserializable("A bigint cannot be represented in JSON");
      case "function":
        return this.unserializable("A function cannot be represented in JSON");
      case "symbol":
        return this.unserializable("A symbol cannot be represented in JSON");
    }
    if (value === null) return null;
    const object = value as object;
    if (this.active.has(object)) return this.unserializable("A cyclic reference");
    this.active.add(object);
    try {
      return Array.isArray(object) ? this.array(object) : this.record(object);
    } finally {
      this.active.delete(object);
    }
  }

  private array(values: readonly unknown[]): SerializableValue[] {
    return values.map((entry, index) => {
      this.keys.push(`[${index}]`);
      try {
        const converted = this.convert(entry, String(index));
        return converted === OMITTED ? null : converted;
      } finally {
        this.keys.pop();
      }
    });
  }

  private record(object: object): { [key: string]: SerializableValue } {
    const entries: Array<[string, SerializableValue]> = [];
    for (const name of Object.keys(object)) {
      this.keys.push(`.${name}`);
      try {
        let entry: unknown = undefined;
        try {
          entry = (object as Record<string, unknown>)[name];
        } catch (error) {
          if (this.unserializable("A property getter threw", error) === OMITTED) continue;
        }
        const converted = this.convert(entry, name);
        if (converted !== OMITTED) entries.push([name, converted]);
      } finally {
        this.keys.pop();
      }
    }
    return Object.fromEntries(entries);
  }

  /** Drop the current value, or throw when the caller asked for errors. */
  private unserializable(message: string, cause?: unknown): typeof OMITTED {
    if (this.strategy === "drop") return OMITTED;
    throw new UnserializableValueError(
      message,
      `$${this.keys.join("")}`,
      cause === undefined ? undefined : { cause },
    );
  }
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
