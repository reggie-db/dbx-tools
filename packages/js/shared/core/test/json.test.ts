import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { json } from "../index.ts";

const { parseNestedJson, parseNestedJsonText } = json;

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

describe("parseNestedJson", () => {
  it("expands JSON objects and arrays held in strings at any depth", () => {
    const inner = JSON.stringify({ list: JSON.stringify([1, { deep: JSON.stringify({ x: 1 }) }]) });
    assert.deepEqual(parseNestedJson({ a: inner, b: [JSON.stringify({ c: true })] }), {
      a: { list: [1, { deep: { x: 1 } }] },
      b: [{ c: true }],
    });
    assert.deepEqual(parseNestedJson(JSON.stringify(JSON.stringify({ twice: 1 }))), { twice: 1 });
  });

  it("leaves scalars, plain text and malformed JSON as authored", () => {
    const value = { n: "42", t: "true", text: "plain", broken: '{"a":', num: 3, nil: null };
    assert.deepEqual(parseNestedJson(value), value);
  });

  it("does not mutate the input, expands shared references and stops at cycles", () => {
    const shared = { s: '{"k":1}' };
    const input: Record<string, unknown> = { one: shared, two: shared };
    input.self = input;
    const output = parseNestedJson(input) as Record<string, unknown>;
    assert.deepEqual(output.one, { s: { k: 1 } });
    assert.deepEqual(output.two, { s: { k: 1 } });
    assert.equal(output.self, input);
    assert.equal(shared.s, '{"k":1}');
  });
});
