import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { json } from "../index.ts";

const { parseNestedJsonText, toSerializable, UnserializableValueError } = json;

describe("json.parse", () => {
  it("parses a well-formed document", () => {
    assert.deepEqual(json.parse('{"a":1}'), { a: 1 });
    assert.deepEqual(json.parse("[1,2]"), [1, 2]);
    assert.equal(json.parse('"text"'), "text");
  });

  it("returns the fallback for malformed JSON instead of throwing", () => {
    assert.equal(json.parse("{not json"), undefined);
    assert.deepEqual(json.parse("{not json", { ok: false }), { ok: false });
  });

  it("treats absent / blank / non-string input as a miss", () => {
    assert.equal(json.parse(undefined), undefined);
    assert.equal(json.parse(null), undefined);
    assert.equal(json.parse("   "), undefined);
    assert.equal(json.parse(42), undefined);
    assert.deepEqual(json.parse(undefined, []), []);
  });
});

describe("json.parseRecord", () => {
  it("returns the object for a record document", () => {
    assert.deepEqual(json.parseRecord('{"name":"pkg"}'), { name: "pkg" });
  });

  it("rejects documents that parse to a non-record", () => {
    assert.equal(json.parseRecord("[1,2]"), undefined);
    assert.equal(json.parseRecord('"text"'), undefined);
    assert.equal(json.parseRecord("null"), undefined);
    assert.equal(json.parseRecord("7"), undefined);
  });

  it("returns undefined for malformed or absent input", () => {
    assert.equal(json.parseRecord("{oops"), undefined);
    assert.equal(json.parseRecord(undefined), undefined);
  });
});

describe("json.boundedPayload", () => {
  it("bounds nested objects and strings without changing the original", () => {
    const data = {
      rows: Array.from({ length: 10_000 }, (_, i) => ({ index: i, payload: "x".repeat(20_000) })),
    };
    const preview = json.boundedPayload(data);
    assert.equal(preview.truncated, true);
    assert.ok(JSON.stringify(preview.value).length < 20_000);
    assert.deepEqual(data.rows.at(-1), { index: 9_999, payload: "x".repeat(20_000) });
    assert.ok(JSON.stringify(json.boundedPayload(data, { characters: 500 }).value).length < 5_000);
  });

  it("keeps small values and survives circular references", () => {
    assert.equal(json.boundedPayload({ a: [1, null, "b"] }).truncated, false);
    const loop: Record<string, unknown> = {};
    loop.self = loop;
    assert.equal(json.boundedPayload(loop).truncated, true);
  });
});

describe("parseNestedJsonText", () => {
  it("parses complete quoted objects and arrays without accepting scalar text", () => {
    assert.deepEqual(parseNestedJsonText('{"nested":true}'), { nested: true });
    assert.deepEqual(parseNestedJsonText('[{"id":1}]'), [{ id: 1 }]);
    assert.equal(parseNestedJsonText("plain text"), undefined);
    assert.equal(parseNestedJsonText("true"), undefined);
    assert.equal(parseNestedJsonText("{ incomplete"), undefined);
  });

  it("decodes repeatedly quoted objects and arrays without accepting quoted scalars", () => {
    for (const value of [{ nested: true }, [{ id: 1 }]]) {
      let encoded = JSON.stringify(value);
      for (let depth = 0; depth < 4; depth += 1) {
        assert.deepEqual(parseNestedJsonText(encoded), value);
        encoded = JSON.stringify(encoded);
      }
    }
    for (const value of ["plain text", "true", "null", "42"]) {
      assert.equal(parseNestedJsonText(JSON.stringify(value)), undefined);
    }
  });

  it("does not repair or strip wrappers from malformed or truncated JSON", () => {
    const complete = JSON.stringify({ answer: "# Results\n\n**Needs refresh**" });
    const truncated = complete.slice(0, -4);
    assert.equal(parseNestedJsonText(truncated), undefined);
    assert.equal(parseNestedJsonText(JSON.stringify(truncated)), undefined);
    assert.equal(parseNestedJsonText(`Prefix ${complete}`), undefined);
  });
});

describe("toSerializable", () => {
  it("matches a JSON round trip without throwing", () => {
    const value = { a: [1, "x", null, true], b: { c: "42" } };
    assert.deepEqual(toSerializable(value), value);
    const lossy = {
      gone: undefined,
      fn: () => 1,
      list: [undefined, Number.NaN, Number.POSITIVE_INFINITY, () => 1, 2],
      at: new Date(0),
      map: new Map([["k", 1]]),
      nan: Number.NaN,
    };
    assert.deepEqual(toSerializable(lossy), JSON.parse(JSON.stringify(lossy)));
    assert.deepEqual(toSerializable(lossy), {
      list: [null, null, null, null, 2],
      at: "1970-01-01T00:00:00.000Z",
      map: {},
      nan: null,
    });
    assert.equal(toSerializable(Number.NaN), null);
    const edge = {
      negativeZero: -0,
      boxed: [new Number(1), new String("s"), new Boolean(false)],
      keyed: { toJSON: (key: string) => `key:${key}` },
      ["__proto__"]: { own: true },
    };
    Object.defineProperty(edge, "__proto__", {
      value: { own: true },
      enumerable: true,
      configurable: true,
      writable: true,
    });
    const converted = toSerializable(edge) as Record<string, unknown>;
    assert.deepEqual(converted, JSON.parse(JSON.stringify(edge)));
    assert.equal(Object.is(converted.negativeZero, 0), true);
    assert.equal(converted.keyed, "key:keyed");
    assert.equal(Object.getPrototypeOf(converted), Object.prototype);
    assert.equal(
      toSerializable({
        toJSON() {
          throw new Error("no");
        },
      }),
      undefined,
    );
    for (const nothing of [undefined, () => 1, Symbol("s"), 1n]) {
      assert.equal(toSerializable(nothing), undefined);
    }
  });

  it("expands objects and arrays held in strings at any depth", () => {
    const inner = JSON.stringify({ list: JSON.stringify([1, { deep: JSON.stringify({ x: 1 }) }]) });
    const options = { parseNested: ["object", "array"] } as const;
    assert.deepEqual(toSerializable({ a: inner, b: [JSON.stringify({ c: true })] }, options), {
      a: { list: [1, { deep: { x: 1 } }] },
      b: [{ c: true }],
    });
    assert.deepEqual(toSerializable(JSON.stringify(JSON.stringify({ twice: 1 })), options), {
      twice: 1,
    });
    const scalars = { n: "42", t: "true", nil: "null", text: "plain", broken: '{"a":' };
    assert.deepEqual(toSerializable(scalars, options), scalars);
  });

  it("parses only the listed scalar types", () => {
    const value = { n: "1.10", t: "true", nil: "null", quoted: '"hi"', obj: '{"a":1}' };
    assert.deepEqual(toSerializable(value, { parseNested: ["number", "boolean"] }), {
      ...value,
      n: 1.1,
      t: true,
    });
    assert.deepEqual(toSerializable(value, { parseNested: ["null", "string"] }), {
      ...value,
      nil: null,
      quoted: "hi",
    });
  });

  it("does not mutate the input and expands shared references", () => {
    const shared = { s: '{"k":1}' };
    const options = { parseNested: ["object"] } as const;
    assert.deepEqual(toSerializable({ one: shared, two: shared }, options), {
      one: { s: { k: 1 } },
      two: { s: { k: 1 } },
    });
    assert.equal(shared.s, '{"k":1}');
  });

  it("drops what JSON cannot carry by default and keeps the rest", () => {
    const cyclic: Record<string, unknown> = { a: '{"b":1}', list: [] };
    cyclic.self = cyclic;
    (cyclic.list as unknown[]).push(cyclic, 2);
    const throwingGetter = Object.defineProperty({ kept: 1 }, "broken", {
      enumerable: true,
      get() {
        throw new Error("getter");
      },
    });
    const value = {
      cyclic,
      big: 1n,
      run: () => 1,
      sym: Symbol("s"),
      bad: {
        toJSON: () => {
          throw new Error("toJSON");
        },
      },
      throwingGetter,
      kept: true,
    };
    assert.deepEqual(toSerializable(value, { parseNested: ["object"] }), {
      cyclic: { a: { b: 1 }, list: [null, 2] },
      throwingGetter: { kept: 1 },
      kept: true,
    });
    assert.deepEqual(toSerializable([1n, () => 1]), [null, null]);
  });

  it("throws with the path of the first unserializable value on request", () => {
    const options = { unserializable: "throw" } as const;
    const cyclic: Record<string, unknown> = { items: [{}] };
    (cyclic.items as Array<Record<string, unknown>>)[0]!.owner = cyclic;
    const cases: Array<[unknown, string]> = [
      [cyclic, "$.items[0].owner"],
      [{ a: { big: 1n } }, "$.a.big"],
      [{ run: () => 1 }, "$.run"],
      [[Symbol("s")], "$[0]"],
      [1n, "$"],
    ];
    for (const [value, path] of cases) {
      assert.throws(
        () => toSerializable(value, options),
        (error: unknown) => error instanceof UnserializableValueError && error.path === path,
      );
    }
    const cause = new Error("toJSON");
    assert.throws(
      () =>
        toSerializable(
          {
            bad: {
              toJSON: () => {
                throw cause;
              },
            },
          },
          options,
        ),
      (error: unknown) =>
        error instanceof UnserializableValueError &&
        error.path === "$.bad" &&
        error.cause === cause,
    );
    assert.deepEqual(toSerializable({ gone: undefined, n: Number.NaN }, options), { n: null });
  });
});
